package services

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"golang.org/x/crypto/ssh"

	"github.com/p-arndt/hop/pkg/sftpx"
	"github.com/p-arndt/hop/pkg/sshx"
	"github.com/p-arndt/hop/pkg/store"
)

// Output batching: a shell chunk is flushed after flushInterval, or sooner once maxBatch bytes are pending.
const (
	readSize      = 32 * 1024
	maxBatch      = 64 * 1024
	flushInterval = 8 * time.Millisecond
)

// conn is one host's connection. A conn is replaced, never reused, after it is lost or disconnected.
type conn struct {
	status ConnStatus
	client *sshx.Client // nil while connecting
	sftp   *sftpx.Client
	// tunnels are the running forwards of this connection, keyed by forward id; tunnelErr holds the
	// last failure per forward id. Both live and die with the connection.
	tunnels   map[int64]*sshx.Tunnel
	tunnelErr map[int64]string
	// abort is closed by Disconnect so a dial blocked on an auth prompt gives up.
	abort     chan struct{}
	abortOnce sync.Once
	// retrying: Retry is dialing for this lost connection.
	retrying bool
	pulse    pulseState
	// wanted holds the tunnels to bring back on this connection that do not run (yet): one that could
	// not start is tried again after the next reconnect.
	wanted map[int64]bool
}

func newConn(status ConnStatus) *conn {
	return &conn{
		status:    status,
		abort:     make(chan struct{}),
		tunnels:   make(map[int64]*sshx.Tunnel),
		tunnelErr: make(map[int64]string),
		wanted:    make(map[int64]bool),
	}
}

// want marks the tunnels to bring back on this connection. Caller holds SessionService.mu.
func (c *conn) want(ids []int64) {
	for _, id := range ids {
		c.wanted[id] = true
	}
}

func (c *conn) cancel() { c.abortOnce.Do(func() { close(c.abort) }) }

// shell is one open pty channel. Whoever removes it from SessionService.shells owns its ShellExit event.
type shell struct {
	alias string
	sess  *sshx.Session
	// ready is closed by the first Resize: the frontend terminal is mounted and listening,
	// so output emitted from then on is not lost. readyTimeout is the fallback.
	ready     chan struct{}
	readyOnce sync.Once
	// done is closed once the shell has ended, and its exit is reported if it ended by itself.
	done chan struct{}
}

const readyTimeout = 3 * time.Second

// cutGrace is how long a shell and its connection wait for each other when both end at once, to tell
// a shell that was cut off from one that exited.
const cutGrace = 500 * time.Millisecond

type promptAnswer struct {
	answers []string
	cancel  bool
}

// SessionService owns one SSH connection per host and any number of shells on it.
type SessionService struct {
	st   *store.Store
	emit func(name string, data any)

	mu      sync.Mutex
	conns   map[string]*conn
	shells  map[string]*shell
	prompts map[string]chan promptAnswer
	// lastRunning remembers which forward ids were running, or were still to be brought back, when a
	// connection went away, for Reconnect.
	lastRunning map[string][]int64
	// cancels maps a running transfer's ID to its context's cancel func (see CancelTransfer).
	cancels map[string]context.CancelFunc
	// hasTar caches per connection whether the remote host has a tar binary (see remoteHasTar).
	hasTar map[*sshx.Client]bool
	// hangUps counts how often in a row a host hung up when asked for its pulse (see hungUpOn).
	hangUps map[string]int
}

func NewSessionService(st *store.Store) *SessionService {
	s := newSessionService(st, defaultEmit)
	sshx.SetJumpResolver(func(name string) (store.Host, bool) {
		h, ok, err := st.HostByAlias(name)
		return h, err == nil && ok
	})
	return s
}

func newSessionService(st *store.Store, emit func(string, any)) *SessionService {
	return &SessionService{
		st:          st,
		emit:        emit,
		conns:       make(map[string]*conn),
		shells:      make(map[string]*shell),
		prompts:     make(map[string]chan promptAnswer),
		lastRunning: make(map[string][]int64),
		cancels:     make(map[string]context.CancelFunc),
		hasTar:      make(map[*sshx.Client]bool),
		hangUps:     make(map[string]int),
	}
}

func defaultEmit(name string, data any) {
	if app := application.Get(); app != nil {
		app.Event.Emit(name, data)
	}
}

func newID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Connect dials alias if not already connected. Blocks through auth (emits auth:prompt).
func (s *SessionService) Connect(alias string) (ConnectResult, error) {
	return s.dial(alias, "", false, nil, false)
}

// ConnectTrusting dials alias, accepting the given unknown host key fingerprint.
func (s *SessionService) ConnectTrusting(alias, fingerprint string) (ConnectResult, error) {
	return s.dial(alias, fingerprint, true, nil, false)
}

// dial connects alias. wanted are the tunnels the caller brings back afterwards. lost says that it
// replaces a lost connection: when the server cannot be reached, the host counts as lost again, so
// Retry can go on.
func (s *SessionService) dial(alias, fingerprint string, trusting bool, wanted []int64, lost bool) (ConnectResult, error) {
	h, ok, err := s.st.HostByAlias(alias)
	if err != nil {
		return ConnectResult{}, err
	}
	if !ok {
		return ConnectResult{}, fmt.Errorf("unknown host %q", alias)
	}

	s.mu.Lock()
	if c := s.conns[alias]; c != nil {
		if c.status == StatusConnected {
			s.mu.Unlock()
			return ConnectResult{Kind: "ok"}, nil
		}
		if c.status == StatusConnecting {
			s.mu.Unlock()
			return ConnectResult{}, fmt.Errorf("already connecting to %q", alias)
		}
		// Ends a Retry that is still dialing for the lost connection.
		c.cancel()
	}
	entry := newConn(StatusConnecting)
	entry.want(wanted)
	s.conns[alias] = entry
	s.mu.Unlock()

	s.send(EventConn, ConnEvent{Alias: alias, Status: StatusConnecting})

	prompter := sshx.PrompterFunc(func(c sshx.Challenge) ([]string, error) {
		return s.ask(alias, entry, c)
	})

	var client *sshx.Client
	if trusting {
		client, err = sshx.ConnectTrusting(h, fingerprint, prompter)
	} else {
		client, err = sshx.Connect(h, prompter)
	}
	if err != nil {
		if kind := retryKind(err); lost && (kind == RetryUnreachable || kind == RetryDropped) {
			if tunnels, ok := s.loseConnecting(alias, entry); ok {
				s.send(EventConn, ConnEvent{Alias: alias, Status: StatusLost, Error: err.Error(), Tunnels: tunnels})
				return ConnectResult{}, err
			}
		}
		s.dropConnecting(alias, entry)
		var uhk *sshx.UnknownHostKeyError
		if errors.As(err, &uhk) {
			s.send(EventConn, ConnEvent{Alias: alias, Status: StatusIdle})
			return ConnectResult{
				Kind:        "hostkey",
				Hostname:    uhk.Hostname,
				Fingerprint: uhk.Fingerprint,
				KeyType:     uhk.KeyType,
			}, nil
		}
		s.send(EventConn, ConnEvent{Alias: alias, Status: StatusIdle, Error: err.Error()})
		return ConnectResult{}, err
	}

	// Touch only feeds frecency ordering; failing to record it must not fail the connection.
	_ = s.st.Touch(alias)

	s.mu.Lock()
	if s.conns[alias] != entry {
		// Disconnect ran while we were dialing.
		s.mu.Unlock()
		client.Close()
		return ConnectResult{}, fmt.Errorf("connection to %q canceled", alias)
	}
	entry.client = client
	entry.status = StatusConnected
	s.mu.Unlock()

	s.send(EventConn, ConnEvent{Alias: alias, Status: StatusConnected})
	go s.watch(alias, entry, client)
	return ConnectResult{Kind: "ok"}, nil
}

// dropConnecting removes a failed dial's placeholder, unless Disconnect already did.
func (s *SessionService) dropConnecting(alias string, entry *conn) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.conns[alias] == entry {
		delete(s.conns, alias)
	}
}

// loseConnecting turns a failed dial's placeholder into a lost connection and returns how many
// tunnels wait for it. ok is false when Disconnect ran meanwhile.
func (s *SessionService) loseConnecting(alias string, entry *conn) (tunnels int, ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.conns[alias] != entry {
		return 0, false
	}
	s.conns[alias] = newConn(StatusLost)
	return len(s.lastRunning[alias]), true
}

// ask is the Prompter for a dial: it surfaces one challenge to the UI and blocks until AnswerPrompt.
func (s *SessionService) ask(alias string, entry *conn, c sshx.Challenge) ([]string, error) {
	id := newID()
	ch := make(chan promptAnswer, 1)

	s.mu.Lock()
	s.prompts[id] = ch
	s.mu.Unlock()

	qs := make([]PromptQuestion, len(c.Questions))
	for i, q := range c.Questions {
		qs[i] = PromptQuestion{Text: q.Text, Echo: q.Echo}
	}
	s.send(EventAuthPrompt, AuthPrompt{
		ID:          id,
		Alias:       alias,
		Name:        c.Name,
		Instruction: c.Instruction,
		Questions:   qs,
		User:        c.User,
		Host:        c.Host,
		Jump:        c.Jump,
		Local:       c.Local,
	})

	var ans promptAnswer
	select {
	case ans = <-ch:
	case <-entry.abort:
		s.mu.Lock()
		delete(s.prompts, id)
		s.mu.Unlock()
		return nil, sshx.ErrAuthCanceled
	}
	if ans.cancel {
		return nil, sshx.ErrAuthCanceled
	}
	return ans.answers, nil
}

// watch reacts to a connection going away. Only the current entry for alias reports; a Disconnect'd one is silent.
func (s *SessionService) watch(alias string, entry *conn, client *sshx.Client) {
	<-client.Lost()
	lostErr := client.LostErr()
	s.settleShells(alias)

	s.mu.Lock()
	delete(s.hasTar, client)
	if s.conns[alias] != entry {
		s.mu.Unlock()
		return
	}
	// Taken while still connected, so a connection with no tunnels left clears lastRunning here.
	tuns := s.takeTunnelsLocked(alias, entry)
	tunnels := len(s.lastRunning[alias])
	entry.status = StatusLost
	sftpc := entry.sftp
	entry.sftp = nil
	dead := s.takeShellsLocked(alias)
	s.mu.Unlock()

	if sftpc != nil {
		sftpc.Close()
	}
	s.stopTunnels(alias, tuns)
	errStr := ""
	if lostErr != nil {
		errStr = lostErr.Error()
	}
	ids := make([]string, 0, len(dead))
	for id, d := range dead {
		d.sess.Close()
		ids = append(ids, id)
	}
	s.send(EventConn, ConnEvent{Alias: alias, Status: StatusLost, Error: errStr, Shells: ids, Tunnels: tunnels})
	for id := range dead {
		s.send(EventShellExit, ShellExit{ID: id, Error: errStr})
	}
}

// settleShells waits briefly until the shells of a lost connection have ended, so one whose program
// exited just before (some servers hang up after the last exit) reports that itself.
func (s *SessionService) settleShells(alias string) {
	s.mu.Lock()
	var open []*shell
	for _, sh := range s.shells {
		if sh.alias == alias {
			open = append(open, sh)
		}
	}
	s.mu.Unlock()
	timeout := time.After(cutGrace)
	for _, sh := range open {
		select {
		case <-sh.done:
		case <-timeout:
			return
		}
	}
}

// takeShellsLocked removes every shell of alias from the map and returns them keyed by id. Caller holds s.mu.
func (s *SessionService) takeShellsLocked(alias string) map[string]*shell {
	out := make(map[string]*shell)
	for id, sh := range s.shells {
		if sh.alias == alias {
			out[id] = sh
			delete(s.shells, id)
		}
	}
	return out
}

// takeShell removes a shell from the map and reports whether this call did, i.e. whether the caller now owns its exit.
func (s *SessionService) takeShell(id string) (*shell, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	sh, ok := s.shells[id]
	if ok {
		delete(s.shells, id)
	}
	return sh, ok
}

// Disconnect closes every shell and the connection of alias.
func (s *SessionService) Disconnect(alias string) error {
	s.mu.Lock()
	c := s.conns[alias]
	if c == nil {
		s.mu.Unlock()
		return nil
	}
	delete(s.conns, alias)
	c.cancel()
	s.forgiveHangUp(alias)
	dead := s.takeShellsLocked(alias)
	tuns := s.takeTunnelsLocked(alias, c)
	sftpc := c.sftp
	c.sftp = nil
	client := c.client
	if client != nil {
		delete(s.hasTar, client)
	}
	s.mu.Unlock()

	for _, d := range dead {
		d.sess.Close()
	}
	if sftpc != nil {
		sftpc.Close()
	}
	// Close the client before the tunnels: a forward stuck dialing through it only unblocks then.
	if client != nil {
		client.Close()
	}
	s.stopTunnels(alias, tuns)
	for id := range dead {
		s.send(EventShellExit, ShellExit{ID: id})
	}
	s.send(EventConn, ConnEvent{Alias: alias, Status: StatusIdle})
	return nil
}

// Status returns the current status of every host that is not idle.
func (s *SessionService) Status() map[string]ConnStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[string]ConnStatus, len(s.conns))
	for alias, c := range s.conns {
		if c.status != StatusIdle {
			out[alias] = c.status
		}
	}
	return out
}

// AnswerPrompt answers a pending auth:prompt. cancel aborts the dial.
func (s *SessionService) AnswerPrompt(id string, answers []string, cancel bool) error {
	s.mu.Lock()
	ch, ok := s.prompts[id]
	if ok {
		delete(s.prompts, id)
	}
	s.mu.Unlock()
	if !ok {
		return fmt.Errorf("no pending auth prompt %q", id)
	}
	ch <- promptAnswer{answers: answers, cancel: cancel} // buffered, and only one answer can reach it
	return nil
}

// OpenShell opens a new shell channel on alias's connection (must be connected) and returns its id.
// Output arrives as shell:data events; the end as one shell:exit event.
func (s *SessionService) OpenShell(alias string, cols, rows int) (string, error) {
	return s.openPTY(alias, func(client *sshx.Client) (*sshx.Session, error) {
		return client.Shell(cols, rows)
	})
}

// openPTY starts a pty session on alias's connection via start, registers it as a shell and
// streams its output. OpenShell and OpenCommand share it.
func (s *SessionService) openPTY(alias string, start func(*sshx.Client) (*sshx.Session, error)) (string, error) {
	s.mu.Lock()
	c := s.conns[alias]
	if c == nil || c.status != StatusConnected {
		s.mu.Unlock()
		return "", fmt.Errorf("not connected to %q", alias)
	}
	client := c.client
	s.mu.Unlock()

	sess, err := start(client)
	if err != nil {
		return "", err
	}

	id := newID()
	s.mu.Lock()
	if s.conns[alias] != c || c.status != StatusConnected {
		s.mu.Unlock()
		sess.Close()
		return "", fmt.Errorf("connection to %q lost while opening shell", alias)
	}
	sh := &shell{alias: alias, sess: sess, ready: make(chan struct{}), done: make(chan struct{})}
	s.shells[id] = sh
	s.mu.Unlock()

	go func() {
		select {
		case <-sh.ready:
		case <-time.After(readyTimeout):
		}
		streamOutput(sess.Stdout, func(b64 string) {
			s.send(EventShellData, ShellData{ID: id, Data: b64})
		})
		waitErr := sess.Wait()
		sess.Close()
		var missing *ssh.ExitMissingError
		if errors.As(waitErr, &missing) {
			// No exit status: most likely the connection went, and watch then reports the shell with it.
			close(sh.done)
			select {
			case <-client.Lost():
				return
			case <-time.After(cutGrace):
			}
		} else {
			defer close(sh.done)
		}
		if _, owned := s.takeShell(id); owned {
			errStr := ""
			if waitErr != nil {
				errStr = waitErr.Error()
			}
			s.send(EventShellExit, ShellExit{ID: id, Error: errStr})
		}
	}()
	return id, nil
}

// streamOutput copies r to emit as base64 chunks. It flushes every flushInterval, or as soon as
// maxBatch bytes are pending, and flushes whatever is left at EOF before returning.
// emit is only ever called from the calling goroutine.
func streamOutput(r io.Reader, emit func(b64 string)) {
	chunks := make(chan []byte)
	go func() {
		defer close(chunks)
		buf := make([]byte, readSize)
		for {
			n, err := r.Read(buf)
			if n > 0 {
				c := make([]byte, n)
				copy(c, buf[:n])
				chunks <- c
			}
			if err != nil {
				return
			}
		}
	}()

	var pending []byte
	flush := func() {
		if len(pending) == 0 {
			return
		}
		emit(base64.StdEncoding.EncodeToString(pending))
		pending = pending[:0]
	}

	var tick <-chan time.Time
	for {
		select {
		case c, ok := <-chunks:
			if !ok {
				flush()
				return
			}
			pending = append(pending, c...)
			if len(pending) >= maxBatch {
				flush()
				tick = nil
			} else if tick == nil {
				tick = time.After(flushInterval)
			}
		case <-tick:
			tick = nil
			flush()
		}
	}
}

// Write sends keyboard input (raw UTF-8 string from xterm onData) to a shell.
func (s *SessionService) Write(id string, data string) error {
	sh, err := s.shellByID(id)
	if err != nil {
		return err
	}
	_, err = sh.sess.Stdin.Write([]byte(data))
	return err
}

// Resize changes the pty size of a shell.
func (s *SessionService) Resize(id string, cols, rows int) error {
	sh, err := s.shellByID(id)
	if err != nil {
		return err
	}
	sh.readyOnce.Do(func() { close(sh.ready) })
	return sh.sess.Resize(cols, rows)
}

// CloseShell closes one shell channel.
func (s *SessionService) CloseShell(id string) error {
	sh, owned := s.takeShell(id)
	if !owned {
		return fmt.Errorf("unknown shell %q", id)
	}
	// The close error is not reported: a channel the server already closed returns one, and that is not a failure here.
	sh.sess.Close()
	s.send(EventShellExit, ShellExit{ID: id})
	return nil
}

func (s *SessionService) shellByID(id string) (*shell, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	sh, ok := s.shells[id]
	if !ok {
		return nil, fmt.Errorf("unknown shell %q", id)
	}
	return sh, nil
}

// ListDir lists a remote directory over SFTP on alias's connection. dir "" = home.
// Returns the resolved absolute dir and its entries (dirs first, then by name).
func (s *SessionService) ListDir(alias, dir string) (string, []FileEntry, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return "", nil, err
	}
	if dir == "" {
		if dir, err = sc.Home(); err != nil {
			return "", nil, err
		}
	}
	infos, err := sc.List(dir)
	if err != nil {
		return "", nil, err
	}
	out := make([]FileEntry, 0, len(infos))
	for _, e := range infos {
		out = append(out, FileEntry{
			Name:    e.Name,
			IsDir:   e.IsDir,
			Size:    e.Size,
			Mode:    e.Mode.String(),
			ModTime: e.ModTime,
		})
	}
	return dir, out, nil
}

// sftpFor returns alias's SFTP client, opening it on first use.
func (s *SessionService) sftpFor(alias string) (*sftpx.Client, error) {
	s.mu.Lock()
	c := s.conns[alias]
	if c == nil || c.status != StatusConnected {
		s.mu.Unlock()
		return nil, fmt.Errorf("not connected to %q", alias)
	}
	if c.sftp != nil {
		sc := c.sftp
		s.mu.Unlock()
		return sc, nil
	}
	client := c.client
	s.mu.Unlock()

	sc, err := sftpx.Open(client.SSHClient())
	if err != nil {
		return nil, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.conns[alias] != c || c.status != StatusConnected {
		sc.Close()
		return nil, fmt.Errorf("connection to %q lost", alias)
	}
	if c.sftp != nil {
		// A concurrent ListDir opened one first; keep theirs.
		sc.Close()
		return c.sftp, nil
	}
	c.sftp = sc
	return sc, nil
}

// ServiceShutdown is called by Wails on application exit; it disconnects every host.
func (s *SessionService) ServiceShutdown() error {
	s.mu.Lock()
	aliases := make([]string, 0, len(s.conns))
	for alias := range s.conns {
		aliases = append(aliases, alias)
	}
	s.mu.Unlock()

	var errs []error
	for _, alias := range aliases {
		errs = append(errs, s.Disconnect(alias))
	}
	return errors.Join(errs...)
}

// send emits through the (replaceable) emit hook, if one is set.
func (s *SessionService) send(name string, data any) {
	if s.emit != nil {
		s.emit(name, data)
	}
}
