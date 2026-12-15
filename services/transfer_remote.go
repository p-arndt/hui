package services

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync"

	"golang.org/x/crypto/ssh"

	"github.com/p-arndt/hop/pkg/sshx"
)

// shellQuote quotes s as one POSIX shell word: wrapped in single quotes, with each embedded
// single quote written as '\”. Every path that goes into a remote command must pass through it.
func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

// tarExtractCmd is the remote command that unpacks a tar archive from stdin into dir. -o gives
// the files to the user running it, not the owner numbers in the archive: those come from this
// machine or another host, where they belong to other users. It only matters for root.
func tarExtractCmd(dir string) string {
	return "tar -xof - -C " + shellQuote(dir)
}

// tarCreateCmd is the remote command that streams name (inside parent) as a tar archive on stdout.
func tarCreateCmd(parent, name string, gzip bool) string {
	flags := "-cf"
	if gzip {
		flags = "-czf"
	}
	// "--" ends the options, so a name starting with "-" is not read as a flag.
	return "tar " + flags + " - -C " + shellQuote(parent) + " -- " + shellQuote(name)
}

// syncBuffer is a bytes.Buffer that an ssh copy goroutine may write to while another goroutine
// reads it. Both sides go through the mutex.
type syncBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

// Write appends p to the buffer.
func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

// String returns the bytes written so far.
func (b *syncBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

// sshFor returns alias's SSH client. It fails unless the host is connected.
func (s *SessionService) sshFor(alias string) (*sshx.Client, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.conns[alias]
	if c == nil || c.status != StatusConnected || c.client == nil {
		return nil, fmt.Errorf("not connected to %q", alias)
	}
	return c.client, nil
}

// newSSHSession opens a fresh exec session on alias's connection. The caller starts a command on it.
func (s *SessionService) newSSHSession(alias string) (*ssh.Session, error) {
	client, err := s.sshFor(alias)
	if err != nil {
		return nil, err
	}
	sess, err := client.SSHClient().NewSession()
	if err != nil {
		return nil, fmt.Errorf("open session on %q: %w", alias, err)
	}
	return sess, nil
}

// remoteHasTar reports whether alias's host has a tar binary. A definite answer is cached per
// connection. A probe that fails at the channel or transport level is not cached, and counts
// as "no tar" for this call only, which selects the SFTP fallback.
func (s *SessionService) remoteHasTar(alias string) bool {
	client, err := s.sshFor(alias)
	if err != nil {
		return false
	}
	s.mu.Lock()
	ok, known := s.hasTar[client]
	s.mu.Unlock()
	if known {
		return ok
	}
	out, err := client.Output("command -v tar")
	var exit *ssh.ExitError
	switch {
	case err == nil:
		ok = strings.TrimSpace(out) != ""
	case errors.As(err, &exit):
		// command -v exits non-zero when tar is missing.
		ok = false
	default:
		return false
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	// Store only while this client is still the live one; a connection dropped during the probe must not leave an entry behind.
	if c := s.conns[alias]; c != nil && c.client == client {
		if s.hasTar == nil {
			s.hasTar = make(map[*sshx.Client]bool)
		}
		s.hasTar[client] = ok
	}
	return ok
}

// remoteCmdErr turns a failed remote command into an error that carries its stderr.
func remoteCmdErr(what string, err error, stderr *syncBuffer) error {
	var exit *ssh.ExitError
	if errors.As(err, &exit) {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = fmt.Sprintf("exit status %d", exit.ExitStatus())
		}
		return fmt.Errorf("%s: %s", what, msg)
	}
	return fmt.Errorf("%s: %w", what, err)
}

// runRemote starts cmd on alias and runs fn with the command's stdin and stdout. what names the
// command in errors ("remote tar"). Cancelling ctx signals the command and closes the session. If fn returns nil, the rest of stdout is drained so the command can finish.
// The outcome is settled by settleRemote: a local error from fn wins, and a broken pipe defers
// to the remote exit status.
func (s *SessionService) runRemote(ctx context.Context, alias, what, cmd string, fn func(stdin io.WriteCloser, stdout io.Reader) error) error {
	sess, err := s.newSSHSession(alias)
	if err != nil {
		return err
	}
	defer sess.Close()
	var stderr syncBuffer
	sess.Stderr = &stderr
	stdin, err := sess.StdinPipe()
	if err != nil {
		return fmt.Errorf("pipe %s stdin: %w", what, err)
	}
	stdout, err := sess.StdoutPipe()
	if err != nil {
		return fmt.Errorf("pipe %s stdout: %w", what, err)
	}
	if err := sess.Start(cmd); err != nil {
		return fmt.Errorf("start %s: %w", what, err)
	}
	// The signal stops a command that never touches its pipes (cp), which a closed session alone
	// would leave running. Servers that do not take signals just ignore it.
	stop := context.AfterFunc(ctx, func() {
		_ = sess.Signal(ssh.SIGTERM)
		sess.Close()
	})
	defer stop()

	localErr := fn(stdin, stdout)
	if localErr == nil {
		// Read to the end so the remote side can exit cleanly.
		_, localErr = io.Copy(io.Discard, stdout)
	}
	return settleRemote(sess, what, localErr, &stderr)
}

// tarStream runs cmd on alias and copies its stdout to w, reporting progress for tr.
func (s *SessionService) tarStream(ctx context.Context, alias string, tr Transfer, cmd string, w io.Writer) (int64, error) {
	var n int64
	err := s.runRemote(ctx, alias, "remote tar", cmd, func(_ io.WriteCloser, stdout io.Reader) error {
		var err error
		n, err = s.copyTransfer(ctx, tr, 0, w, stdout)
		return err
	})
	return n, err
}

// settleRemote ends a remote command whose local side finished with localErr. A local failure
// closes the session, so a remote tar blocked on a full window exits, and is reported as is.
// A broken pipe or early end of stream means the remote side failed, so its exit status is
// reported instead. Without a local error, the exit status decides.
func settleRemote(sess *ssh.Session, what string, localErr error, stderr *syncBuffer) error {
	if localErr != nil && !isPipeBreak(localErr) {
		sess.Close()
		if msg := strings.TrimSpace(stderr.String()); msg != "" {
			return fmt.Errorf("%w (%s: %s)", localErr, what, msg)
		}
		return localErr
	}
	if werr := sess.Wait(); werr != nil {
		return remoteCmdErr(what, werr, stderr)
	}
	return localErr
}

// isPipeBreak reports whether err says the other end of a stream went away.
func isPipeBreak(err error) bool {
	return errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.ErrClosedPipe)
}
