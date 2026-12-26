package services

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/binary"
	"io"
	"net"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/p-arndt/hop/pkg/store"
	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

// testSSH is an in-process SSH server for tests that need a live connection: a shell that
// echoes what it is sent, SFTP on an in-memory file system (POSIX paths, also on Windows),
// direct-tcpip for local forwards and keepalive replies. It accepts any client without auth.
type testSSH struct {
	Host store.Host

	// Exec answers "exec" requests; nil (the default) fails every command with exit 127,
	// which also makes remoteHasTar report false, so transfers take the SFTP path.
	// Set it before connecting.
	Exec func(cmd string, stdin io.Reader, stdout, stderr io.Writer) uint32
	// DenyWrites makes SFTP refuse to open files for writing, as for a file of another user.
	DenyWrites atomic.Bool

	ln    net.Listener
	mu    sync.Mutex
	cfg   *ssh.ServerConfig
	conns []*ssh.ServerConn
	cmds  []string
}

// testHostKey returns a fresh host key.
func testHostKey(t *testing.T) ssh.Signer {
	t.Helper()
	_, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("host key: %v", err)
	}
	signer, err := ssh.NewSignerFromKey(private)
	if err != nil {
		t.Fatalf("signer: %v", err)
	}
	return signer
}

// SetConfig changes how the server treats connections from now on.
func (s *testSSH) SetConfig(change func(*ssh.ServerConfig)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := *s.cfg
	change(&next)
	s.cfg = &next
}

func (s *testSSH) config() *ssh.ServerConfig {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.cfg
}

// newTestSSH starts a server, points HOME/USERPROFILE at a temp dir (so known_hosts is a fresh
// file) and returns it. Everything is torn down with the test.
func newTestSSH(t *testing.T, alias string) *testSSH {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	// No agent: authentication is "none", and a real agent would only slow the dial.
	t.Setenv("SSH_AUTH_SOCK", "")

	cfg := &ssh.ServerConfig{NoClientAuth: true}
	cfg.AddHostKey(testHostKey(t))

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	_, portText, _ := net.SplitHostPort(ln.Addr().String())
	port, _ := strconv.Atoi(portText)

	srv := &testSSH{
		Host: store.Host{Alias: alias, HostName: "127.0.0.1", Port: port, User: "tester"},
		ln:   ln,
		cfg:  cfg,
	}
	fs := sftp.InMemHandler()
	fs.FilePut = denyWriter{fs.FilePut, &srv.DenyWrites}
	go func() {
		for {
			nc, err := ln.Accept()
			if err != nil {
				return
			}
			go srv.serve(nc, srv.config(), fs)
		}
	}()
	t.Cleanup(srv.Close)
	return srv
}

type denyWriter struct {
	sftp.FileWriter
	deny *atomic.Bool
}

func (w denyWriter) Filewrite(r *sftp.Request) (io.WriterAt, error) {
	if w.deny.Load() {
		return nil, sftp.ErrSSHFxPermissionDenied
	}
	return w.FileWriter.Filewrite(r)
}

// Close stops accepting and drops every live connection.
func (s *testSSH) Close() {
	s.ln.Close()
	s.DropConnections()
}

// DropConnections closes the server side of every connection, as a lost network would.
func (s *testSSH) DropConnections() {
	s.mu.Lock()
	conns := s.conns
	s.conns = nil
	s.mu.Unlock()
	for _, c := range conns {
		c.Close()
	}
}

// Commands returns the exec commands received so far.
func (s *testSSH) Commands() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.cmds...)
}

func (s *testSSH) serve(nc net.Conn, cfg *ssh.ServerConfig, fs sftp.Handlers) {
	sc, chans, reqs, err := ssh.NewServerConn(nc, cfg)
	if err != nil {
		nc.Close()
		return
	}
	s.mu.Lock()
	s.conns = append(s.conns, sc)
	s.mu.Unlock()

	go func() {
		for r := range reqs {
			// keepalive@openssh.com and anything else global: a plain yes/no reply.
			if r.WantReply {
				_ = r.Reply(r.Type == "keepalive@openssh.com", nil)
			}
		}
	}()
	for nch := range chans {
		switch nch.ChannelType() {
		case "session":
			ch, creqs, err := nch.Accept()
			if err != nil {
				continue
			}
			go s.session(ch, creqs, fs)
		case "direct-tcpip":
			s.directTCPIP(nch)
		default:
			_ = nch.Reject(ssh.UnknownChannelType, "unsupported")
		}
	}
}

func (s *testSSH) session(ch ssh.Channel, reqs <-chan *ssh.Request, fs sftp.Handlers) {
	exit := func(code uint32) {
		b := make([]byte, 4)
		binary.BigEndian.PutUint32(b, code)
		_, _ = ch.SendRequest("exit-status", false, b)
		ch.Close()
	}
	for r := range reqs {
		switch r.Type {
		case "pty-req", "window-change", "env":
			_ = r.Reply(true, nil)
		case "shell":
			_ = r.Reply(true, nil)
			go func() {
				// Echo everything back, like a terminal with local echo and nothing else.
				_, _ = io.Copy(ch, ch)
				exit(0)
			}()
		case "exec":
			var p struct{ Command string }
			if ssh.Unmarshal(r.Payload, &p) != nil {
				_ = r.Reply(false, nil)
				continue
			}
			_ = r.Reply(true, nil)
			s.mu.Lock()
			s.cmds = append(s.cmds, p.Command)
			run := s.Exec
			s.mu.Unlock()
			go func() {
				code := uint32(127)
				if run != nil {
					code = run(p.Command, ch, ch, ch.Stderr())
				} else {
					_, _ = io.WriteString(ch.Stderr(), "sh: command not found\n")
				}
				_ = ch.CloseWrite()
				exit(code)
			}()
		case "subsystem":
			var p struct{ Name string }
			if ssh.Unmarshal(r.Payload, &p) != nil || p.Name != "sftp" {
				_ = r.Reply(false, nil)
				continue
			}
			_ = r.Reply(true, nil)
			go func() {
				srv := sftp.NewRequestServer(ch, fs)
				_ = srv.Serve()
				srv.Close()
				ch.Close()
			}()
		default:
			if r.WantReply {
				_ = r.Reply(false, nil)
			}
		}
	}
}

func (s *testSSH) directTCPIP(nch ssh.NewChannel) {
	var p struct {
		Host       string
		Port       uint32
		OriginHost string
		OriginPort uint32
	}
	if ssh.Unmarshal(nch.ExtraData(), &p) != nil {
		_ = nch.Reject(ssh.ConnectionFailed, "bad payload")
		return
	}
	target, err := net.DialTimeout("tcp", net.JoinHostPort(p.Host, strconv.Itoa(int(p.Port))), 5*time.Second)
	if err != nil {
		_ = nch.Reject(ssh.ConnectionFailed, err.Error())
		return
	}
	ch, reqs, err := nch.Accept()
	if err != nil {
		target.Close()
		return
	}
	go ssh.DiscardRequests(reqs)
	go func() {
		_, _ = io.Copy(ch, target)
		ch.Close()
	}()
	go func() {
		_, _ = io.Copy(target, ch)
		target.Close()
	}()
}

// connectTestSession adds srv's host to a fresh store, connects a SessionService to it
// (trusting the host key on first contact) and returns the service and its event names.
func connectTestSession(t *testing.T, srv *testSSH) (*SessionService, *store.Store, *eventLog) {
	t.Helper()
	st := newTestStore(t)
	if _, err := st.Add(srv.Host); err != nil {
		t.Fatalf("add host: %v", err)
	}
	log := &eventLog{}
	s := newSessionService(st, log.add)
	t.Cleanup(func() { _ = s.ServiceShutdown() })

	r, err := s.Connect(srv.Host.Alias)
	if err != nil {
		t.Fatalf("Connect: %v", err)
	}
	if r.Kind == "hostkey" {
		r, err = s.ConnectTrusting(srv.Host.Alias, r.Fingerprint)
		if err != nil {
			t.Fatalf("ConnectTrusting: %v", err)
		}
	}
	if r.Kind != "ok" {
		t.Fatalf("connect result %q, want ok", r.Kind)
	}
	return s, st, log
}

// eventLog records emitted events, safe for concurrent use.
type eventLog struct {
	mu     sync.Mutex
	events []loggedEvent
}

type loggedEvent struct {
	Name string
	Data any
}

func (l *eventLog) add(name string, data any) {
	l.mu.Lock()
	l.events = append(l.events, loggedEvent{name, data})
	l.mu.Unlock()
}

// All returns a copy of the events so far.
func (l *eventLog) All() []loggedEvent {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]loggedEvent(nil), l.events...)
}

// waitFor polls until cond holds or the timeout passes; it fails the test on timeout.
func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}
