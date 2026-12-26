package services

import (
	"errors"
	"fmt"
	"io"
	"path"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
)

// sudoPatience is how long sudo may stay silent before it counts as stuck, for example on a
// second factor it asks for in words of its own. A variable so tests can shorten it.
var sudoPatience = 30 * time.Second

var errSudoStuck = errors.New("sudo did not answer. It may be waiting for something other than a password, like a second factor")

// SudoSave says how a save with sudo went. Kind is "ok", "password" when sudo needs one, or "wrong"
// when it refused the one it got. Nothing was written unless it is "ok".
type SudoSave struct {
	Kind string `json:"kind"`
}

// sudoRunScript runs sudo with the script's arguments. Its own exit status 127 says there is no
// sudo; the C locale keeps sudo's messages in the English sudoRefusal knows.
const sudoRunScript = `LC_ALL=C; export LC_ALL
command -v sudo >/dev/null 2>&1 || exit 127
exec sudo "$@"`

// sudoWriteScript runs as root and replaces file $1 with the $2 bytes on stdin. It prints $3 once
// it is ready for them, so nothing is sent while sudo itself still reads stdin.
//
// The new file is prepared in a folder only root can enter, beside the target so that mv is one
// atomic rename: whoever owns the target's folder cannot slip a link in its place. cp takes over
// owner, group and mode; -a adds ACLs and SELinux labels where cp knows it. The x keeps
// the command substitution from eating line breaks at the end of the name.
const sudoWriteScript = `t=$1
if [ -L "$t" ]; then
  t=$(readlink -f -- "$t" && echo x) || { echo "cannot follow the link" >&2; exit 1; }
  t=${t%??}
  if [ -e "$1" ] && [ ! -e "$t" ]; then echo "cannot follow the link" >&2; exit 1; fi
fi
if [ -e "$t" ] && [ ! -f "$t" ]; then echo "not a regular file" >&2; exit 1; fi
w=${t%/*}/.hui-$3
mkdir -m 700 -- "$w" || exit 1
trap 'cd /; rm -rf -- "$w"' EXIT
trap 'exit 1' HUP INT PIPE TERM
cd -P -- "$w" || exit 1
if [ -e "$t" ]; then
  cp -a -- "$t" new 2>/dev/null || cp -p -- "$t" new || exit 1
else
  : > new && chmod 644 new || exit 1
fi
echo "$3"
cat > new || exit 1
[ $(wc -c < new) -eq "$2" ] || { echo "the content did not arrive completely" >&2; exit 1; }
mv -f -- new "$t"`

// WriteTextSudo saves content like WriteText, but as root through sudo on the server. Without a
// password it saves only if sudo asks for none. The password goes to sudo's stdin and nowhere
// else, and only once sudo asks for it.
func (s *SessionService) WriteTextSudo(alias, target, content, password string) (SudoSave, error) {
	if !path.IsAbs(target) {
		return SudoSave{}, fmt.Errorf("save %s: not an absolute path", target)
	}
	// sudo reads one line. What follows a line break would be left for the script to read.
	if strings.ContainsAny(password, "\r\n") {
		return SudoSave{Kind: "wrong"}, nil
	}
	if password == "" {
		kind, err := s.sudoProbe(alias)
		if err != nil {
			return SudoSave{}, fmt.Errorf("save %s: %w", target, err)
		}
		if kind != "ok" {
			return SudoSave{Kind: kind}, nil
		}
	}
	kind, err := s.sudoWrite(alias, path.Clean(target), content, password)
	if err != nil {
		return SudoSave{}, fmt.Errorf("save %s: %w", target, err)
	}
	return SudoSave{Kind: kind}, nil
}

// sudoProbe returns "ok" if sudo runs commands without a password, else the Kind for SudoSave. -k
// leaves a password that was given in a terminal moments ago out of it.
func (s *SessionService) sudoProbe(alias string) (string, error) {
	sess, err := s.newSSHSession(alias)
	if err != nil {
		return "", err
	}
	defer sess.Close()
	var stderr syncBuffer
	sess.Stderr = &stderr
	if err := sess.Run(sudoCmd("-k", "-n", "true")); err != nil {
		return sudoRefusal(err, stderr.String())
	}
	return "ok", nil
}

// sudoWrite runs sudoWriteScript and returns the Kind for SudoSave.
func (s *SessionService) sudoWrite(alias, target, content, password string) (string, error) {
	sess, err := s.newSSHSession(alias)
	if err != nil {
		return "", err
	}
	// Also what ends a sudo that still waits for a password: closing takes its stdin away.
	defer sess.Close()

	changed := make(chan struct{}, 1)
	stdout, stderr := &watchedBuffer{changed: changed}, &watchedBuffer{changed: changed}
	sess.Stdout, sess.Stderr = stdout, stderr
	stdin, err := sess.StdinPipe()
	if err != nil {
		return "", fmt.Errorf("pipe sudo stdin: %w", err)
	}

	// A prompt nothing else prints says when sudo reads a password, and that it rejected the last
	// one, in any language and with any sudoers settings.
	ready, prompt := newID(), "hui-"+newID()
	args := []string{"-k", "-n"}
	if password != "" {
		args = []string{"-k", "-S", "-p", prompt}
	}
	args = append(args, "--", "sh", "-c", sudoWriteScript, "hui", target, strconv.Itoa(len(content)), ready)
	if err := sess.Start(sudoCmd(args...)); err != nil {
		return "", fmt.Errorf("start sudo: %w", err)
	}
	var exitErr error
	exited := make(chan struct{})
	go func() {
		exitErr = sess.Wait()
		close(exited)
	}()

	// What sudo and the script had to say, without the prompt nobody should see.
	said := func() string { return strings.ReplaceAll(stderr.String(), prompt, "") }

	sent := false
	patience := time.NewTimer(sudoPatience)
	defer patience.Stop()
	for !strings.Contains(stdout.String(), ready) {
		select {
		case <-changed:
			switch asked := strings.Count(stderr.String(), prompt); {
			case asked > 1:
				return "wrong", nil
			case asked == 1 && !sent:
				sent = true
				patience.Reset(sudoPatience)
				if _, err := io.WriteString(stdin, password+"\n"); err != nil {
					return "", fmt.Errorf("answer sudo: %w", err)
				}
			}
		case <-exited:
			if strings.Contains(stdout.String(), ready) {
				continue
			}
			return sudoRefusal(exitErr, said())
		case <-patience.C:
			return "", errSudoStuck
		}
	}

	_, sendErr := io.WriteString(stdin, content)
	if sendErr == nil {
		sendErr = stdin.Close()
	}
	<-exited
	if exitErr != nil {
		// Why the script gave up says more than the pipe that broke because of it.
		return "", remoteFailure(exitErr, said())
	}
	if sendErr != nil {
		return "", fmt.Errorf("send the content: %w", sendErr)
	}
	return "ok", nil
}

// sudoCmd is the remote command that runs sudo with args. They stay arguments of one sh, so each is
// quoted once: a second level would not survive a login shell like fish, where a backslash
// counts inside single quotes.
func sudoCmd(args ...string) string {
	cmd := posixSh(sudoRunScript) + " hui"
	for _, a := range args {
		cmd += " " + shellQuote(a)
	}
	return cmd
}

// sudoRefusal explains a sudo that ended before it ran its command: a Kind for SudoSave, or an error.
// It knows the words of sudo and of sudo-rs.
func sudoRefusal(exitErr error, stderr string) (string, error) {
	var exit *ssh.ExitError
	if errors.As(exitErr, &exit) && exit.ExitStatus() == 127 {
		return "", errors.New("sudo is not installed on the server")
	}
	says := func(parts ...string) bool {
		for _, p := range parts {
			if strings.Contains(strings.ToLower(stderr), p) {
				return true
			}
		}
		return false
	}
	switch {
	case says("must have a tty", "no tty present"):
		return "", errors.New("sudo on the server works in a terminal only (requiretty in its sudoers)")
	case says("not in the sudoers", "not allowed to", "may not run sudo", "i'm afraid i can't do that"):
		return "", errors.New("your account may not do this with sudo on the server")
	case says("password is required", "authentication is required"):
		return "password", nil
	case says("incorrect password", "incorrect authentication", "authentication failed"):
		return "wrong", nil
	}
	return "", remoteFailure(exitErr, stderr)
}

// remoteFailure is the last line a failed command wrote to stderr, or how it ended if it wrote none.
func remoteFailure(exitErr error, stderr string) error {
	var exit *ssh.ExitError
	if exitErr != nil && !errors.As(exitErr, &exit) {
		return errors.New("the connection was lost before the server confirmed the save")
	}
	lines := strings.Split(strings.TrimSpace(stderr), "\n")
	if last := strings.TrimSpace(lines[len(lines)-1]); last != "" {
		return errors.New(last)
	}
	if exitErr == nil {
		return errors.New("sudo ended without an answer")
	}
	return exitErr
}

// watchedBuffer is a syncBuffer that says when something was written to it.
type watchedBuffer struct {
	syncBuffer
	changed chan<- struct{}
}

func (b *watchedBuffer) Write(p []byte) (int, error) {
	n, err := b.syncBuffer.Write(p)
	select {
	case b.changed <- struct{}{}:
	default: // one unread signal is enough
	}
	return n, err
}
