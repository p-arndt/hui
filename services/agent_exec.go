package services

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/ssh"
)

// Limits for agent commands (MCP-23); the spec makes them settings later.
const (
	agentCmdTimeout   = 60 * time.Second
	agentOutputLimit  = 64 << 10
	agentReadMax      = 1 << 20 // read_file size limit
	agentBinaryProbe  = 8 << 10 // read_file looks for a NUL byte in this much
	agentResolveLimit = 15 * time.Second
)

// cappedBuffer keeps the first limit bytes written to it and counts the rest. Write never
// fails, so the remote command is never blocked by a full buffer.
type cappedBuffer struct {
	mu    sync.Mutex
	limit int
	buf   bytes.Buffer
	total int
}

func (b *cappedBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.total += len(p)
	if room := b.limit - b.buf.Len(); room > 0 {
		b.buf.Write(p[:min(room, len(p))])
	}
	return len(p), nil
}

func (b *cappedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

// cut is how many bytes were dropped.
func (b *cappedBuffer) cut() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.total - b.buf.Len()
}

func (b *cappedBuffer) size() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.total
}

// execResult is one finished agent command.
type execResult struct {
	exitCode int // -1 when there is none (stopped, signal)
	signal   string
	timedOut bool
	timeout  time.Duration
	stdout   *cappedBuffer
	stderr   *cappedBuffer
}

// agentExec runs cmd on alias's connection without a terminal and without input: stdin is left
// unset, so the session sends EOF at once and a prompt for a password fails instead of hanging
// (MCP-26). Past timeout the command gets SIGTERM and the session is closed (MCP-24). An error
// means it could not run, or ctx ended (client gone, kill switch).
func (s *SessionService) agentExec(ctx context.Context, alias, cmd string, timeout time.Duration, limit int) (execResult, error) {
	res := execResult{
		exitCode: -1,
		timeout:  timeout,
		stdout:   &cappedBuffer{limit: limit},
		stderr:   &cappedBuffer{limit: limit},
	}
	sess, err := s.newSSHSession(alias)
	if err != nil {
		return res, err
	}
	defer sess.Close()
	sess.Stdout = res.stdout
	sess.Stderr = res.stderr

	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	stop := context.AfterFunc(runCtx, func() {
		_ = sess.Signal(ssh.SIGTERM)
		sess.Close()
	})
	defer stop()

	err = sess.Run(cmd)
	if ctx.Err() != nil {
		return res, ctx.Err()
	}
	if errors.Is(runCtx.Err(), context.DeadlineExceeded) {
		res.timedOut = true
		return res, nil
	}
	var exit *ssh.ExitError
	var missing *ssh.ExitMissingError
	switch {
	case err == nil:
		res.exitCode = 0
	case errors.As(err, &exit):
		res.exitCode = exit.ExitStatus()
		res.signal = exit.Signal()
	case errors.As(err, &missing):
		// The server sent no exit status; -1 says so.
	default:
		return res, fmt.Errorf("run on %q: %w", alias, err)
	}
	return res, nil
}

// inputHints are stderr phrases of programs that wanted input or a terminal.
var inputHints = []string{
	"a terminal is required", "no tty present", "password", "passphrase", "askpass",
	"not a tty", "inappropriate ioctl", "[y/n]", "(yes/no", "end of file",
}

// wantedInput reports whether stderr suggests the command waited for input.
func wantedInput(stderr string) bool {
	low := strings.ToLower(stderr)
	for _, h := range inputHints {
		if strings.Contains(low, h) {
			return true
		}
	}
	return false
}

// format is what the agent gets: exit code, stdout and stderr separately, and what was cut or stopped (MCP-25, MCP-27).
func (r execResult) format() string {
	var b strings.Builder
	switch {
	case r.timedOut:
		fmt.Fprintf(&b, "exit code: none (time limit of %s reached: the command was stopped)\n", r.timeout)
	case r.signal != "":
		fmt.Fprintf(&b, "exit code: none (killed by signal %s)\n", r.signal)
	default:
		fmt.Fprintf(&b, "exit code: %d\n", r.exitCode)
	}
	section := func(name string, buf *cappedBuffer) {
		fmt.Fprintf(&b, "--- %s (%d bytes) ---\n", name, buf.size())
		b.WriteString(buf.String())
		if !strings.HasSuffix(buf.String(), "\n") && buf.size() > 0 {
			b.WriteByte('\n')
		}
		if n := buf.cut(); n > 0 {
			fmt.Fprintf(&b, "[%s cut: %d bytes not shown, only the first %d]\n", name, n, buf.limit)
		}
	}
	section("stdout", r.stdout)
	section("stderr", r.stderr)
	if r.exitCode != 0 && wantedInput(r.stderr.String()) {
		b.WriteString("[note: the command probably waited for input or a terminal; agent commands get neither, so it failed]\n")
	}
	return b.String()
}

// outputBytes is the full output size, cut or not.
func (r execResult) outputBytes() int {
	return r.stdout.size() + r.stderr.size()
}

// agentResolve resolves p on alias to an absolute path (MCP-32). A path that does not
// resolve is an error, never passed on unresolved.
func (s *SessionService) agentResolve(ctx context.Context, alias, p string) (string, error) {
	cmd, err := cmdResolve(p)
	if err != nil {
		return "", err
	}
	res, err := s.agentExec(ctx, alias, cmd, agentResolveLimit, maxPathLen*2)
	if err != nil {
		return "", err
	}
	out := res.stdout.String()
	if res.exitCode != 0 || !strings.HasPrefix(out, "/") || res.stdout.cut() > 0 {
		return "", fmt.Errorf("cannot resolve %q (does it exist?)", p)
	}
	return out, nil
}

// agentReadFile reads a resolved text file over SFTP: regular files only, at most max bytes,
// and nothing with a NUL byte near the start (MCP-28).
func (s *SessionService) agentReadFile(alias, resolved string, max int64) ([]byte, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return nil, err
	}
	info, err := sc.Stat(resolved)
	if err != nil {
		return nil, err
	}
	if !info.Mode.IsRegular() {
		return nil, fmt.Errorf("%s is not a regular file; use list_dir for folders", resolved)
	}
	tooBig := fmt.Errorf("%s is larger than %d bytes; use tail_file, or run_command with head or grep", resolved, max)
	if info.Size > max {
		return nil, tooBig
	}
	r, _, err := sc.Open(resolved)
	if err != nil {
		return nil, err
	}
	defer r.Close()
	// Read through a limit anyway: the size of some files (/proc) says nothing.
	data, err := io.ReadAll(io.LimitReader(r, max+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > max {
		return nil, tooBig
	}
	if bytes.IndexByte(data[:min(len(data), agentBinaryProbe)], 0) >= 0 {
		return nil, fmt.Errorf("%s looks binary; read_file only reads text", resolved)
	}
	return data, nil
}

// summary is the first non-empty line of the error output, else of the output, cut to 200
// bytes: enough for the user to see why a command failed ("sudo: a password is required").
func (r execResult) summary() string {
	if r.timedOut {
		return fmt.Sprintf("stopped after %s (time limit)", r.timeout)
	}
	for _, b := range []*cappedBuffer{r.stderr, r.stdout} {
		if b == nil {
			continue
		}
		for _, line := range strings.Split(b.String(), "\n") {
			if line = strings.TrimSpace(line); line != "" {
				return shorten(line, 200)
			}
		}
	}
	return ""
}
