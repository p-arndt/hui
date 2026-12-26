package services

import (
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"github.com/p-arndt/hop/pkg/store"
	"golang.org/x/crypto/ssh"
)

// lostSession connects to srv, drops the connection and waits until it is reported lost.
func lostSession(t *testing.T, srv *testSSH) (*SessionService, *eventLog) {
	t.Helper()
	s, _, log := connectTestSession(t, srv)
	srv.DropConnections()
	waitFor(t, "lost status", func() bool { return s.Status()[srv.Host.Alias] == StatusLost })
	return s, log
}

func wantRetry(t *testing.T, s *SessionService, alias string, want RetryKind) {
	t.Helper()
	r, err := s.Retry(alias)
	if err != nil {
		t.Fatalf("Retry: %v", err)
	}
	if r.Kind != want {
		t.Fatalf("Retry = %+v, want %q", r, want)
	}
}

// wantUntouched fails if a retry asked something, reported a status or gave up the lost connection.
func wantUntouched(t *testing.T, s *SessionService, log *eventLog, alias string) {
	t.Helper()
	if n := len(liveEvents(log, EventAuthPrompt)); n != 0 {
		t.Errorf("the retry asked %d questions, want none", n)
	}
	if got := liveConnStatuses(log, alias); got[len(got)-1] != StatusLost {
		t.Errorf("conn events = %v, want the last one lost", got)
	}
	if got := s.Status()[alias]; got != StatusLost {
		t.Errorf("Status = %q, want lost", got)
	}
}

func TestLiveRetryBringsConnectionAndTunnelsBack(t *testing.T) {
	srv := newTestSSH(t, "retry-ok")
	s, st, log := connectTestSession(t, srv)
	h, _, err := st.HostByAlias("retry-ok")
	if err != nil {
		t.Fatalf("HostByAlias: %v", err)
	}
	fid, err := st.AddForward(h.ID, store.Forward{Kind: store.ForwardLocal, BindHost: "127.0.0.1", BindPort: freePort(t), TargetHost: "127.0.0.1", TargetPort: srv.Host.Port})
	if err != nil {
		t.Fatalf("AddForward: %v", err)
	}
	if err := s.StartTunnel("retry-ok", fid); err != nil {
		t.Fatalf("StartTunnel: %v", err)
	}
	id, err := s.OpenShell("retry-ok", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}

	srv.DropConnections()
	waitFor(t, "lost event", func() bool {
		got := liveConnStatuses(log, "retry-ok")
		return got[len(got)-1] == StatusLost
	})
	events := liveEvents(log, EventConn)
	lost := events[len(events)-1].Data.(ConnEvent)
	if len(lost.Shells) != 1 || lost.Shells[0] != id || lost.Tunnels != 1 {
		t.Errorf("lost event = %+v, want shell %s and one tunnel", lost, id)
	}

	wantRetry(t, s, "retry-ok", RetryOK)
	if got := s.Status()["retry-ok"]; got != StatusConnected {
		t.Errorf("Status = %q, want connected", got)
	}
	tuns, err := s.Tunnels("retry-ok")
	if err != nil || len(tuns) != 1 || !tuns[0].Running {
		t.Errorf("Tunnels = %+v, %v; want it running again", tuns, err)
	}
	if _, err := s.OpenShell("retry-ok", 80, 24); err != nil {
		t.Errorf("OpenShell after Retry: %v", err)
	}
	// The new connection is watched like the first one.
	srv.DropConnections()
	waitFor(t, "second loss", func() bool { return s.Status()["retry-ok"] == StatusLost })
}

// A tunnel that could not start after one reconnect is still wanted after the next, unless the user
// stopped it.
func TestLiveRetryKeepsATunnelThatCouldNotStart(t *testing.T) {
	for name, stop := range map[string]bool{"left alone": false, "stopped by hand": true} {
		t.Run(name, func(t *testing.T) {
			srv := newTestSSH(t, "retry-tunnel")
			s, st, log := connectTestSession(t, srv)
			h, _, err := st.HostByAlias("retry-tunnel")
			if err != nil {
				t.Fatalf("HostByAlias: %v", err)
			}
			port := freePort(t)
			fid, err := st.AddForward(h.ID, store.Forward{Kind: store.ForwardLocal, BindHost: "127.0.0.1", BindPort: port, TargetHost: "127.0.0.1", TargetPort: srv.Host.Port})
			if err != nil {
				t.Fatalf("AddForward: %v", err)
			}
			if err := s.StartTunnel("retry-tunnel", fid); err != nil {
				t.Fatalf("StartTunnel: %v", err)
			}
			drop := func() ConnEvent {
				t.Helper()
				srv.DropConnections()
				waitFor(t, "lost event", func() bool {
					got := liveConnStatuses(log, "retry-tunnel")
					return got[len(got)-1] == StatusLost
				})
				events := liveEvents(log, EventConn)
				return events[len(events)-1].Data.(ConnEvent)
			}

			drop()
			var taken net.Listener
			waitFor(t, "the tunnel's port", func() bool {
				taken, err = net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
				return err == nil
			})
			wantRetry(t, s, "retry-tunnel", RetryOK)
			taken.Close()
			want := 1
			if stop {
				want = 0
				if err := s.StopTunnel("retry-tunnel", fid); err != nil {
					t.Fatalf("StopTunnel: %v", err)
				}
			}
			if lost := drop(); lost.Tunnels != want {
				t.Errorf("lost event counts %d tunnels, want %d", lost.Tunnels, want)
			}
			wantRetry(t, s, "retry-tunnel", RetryOK)
			tuns, err := s.Tunnels("retry-tunnel")
			if err != nil || len(tuns) != 1 || tuns[0].Running == stop {
				t.Errorf("Tunnels = %+v, %v; want running %v", tuns, err, !stop)
			}
		})
	}
}

func freePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

func TestLiveRetryNeverAsks(t *testing.T) {
	srv := newTestSSH(t, "retry-ask")
	s, log := lostSession(t, srv)
	passwords := 0
	srv.SetConfig(func(c *ssh.ServerConfig) {
		c.NoClientAuth = false
		c.PasswordCallback = func(ssh.ConnMetadata, []byte) (*ssh.Permissions, error) {
			passwords++
			return nil, errors.New("wrong")
		}
	})
	wantRetry(t, s, "retry-ask", RetryNeedsAnswer)
	wantUntouched(t, s, log, "retry-ask")
	if passwords != 0 {
		t.Errorf("the retry sent %d passwords", passwords)
	}
}

func TestLiveRetryStopsWhenDenied(t *testing.T) {
	srv := newTestSSH(t, "retry-denied")
	s, log := lostSession(t, srv)
	srv.SetConfig(func(c *ssh.ServerConfig) {
		c.NoClientAuth = false
		c.PublicKeyCallback = func(ssh.ConnMetadata, ssh.PublicKey) (*ssh.Permissions, error) {
			return nil, errors.New("no")
		}
	})
	wantRetry(t, s, "retry-denied", RetryDenied)
	wantUntouched(t, s, log, "retry-denied")
}

func TestLiveRetryNeverTrustsAHostKey(t *testing.T) {
	srv := newTestSSH(t, "retry-key")
	s, log := lostSession(t, srv)
	known := filepath.Join(os.Getenv("HOME"), ".ssh", "known_hosts")
	before, err := os.ReadFile(known)
	if err != nil {
		t.Fatalf("known_hosts: %v", err)
	}

	swapped := &ssh.ServerConfig{NoClientAuth: true}
	swapped.AddHostKey(testHostKey(t))
	srv.SetConfig(func(c *ssh.ServerConfig) { *c = *swapped })
	wantRetry(t, s, "retry-key", RetryHostKey)
	if after, _ := os.ReadFile(known); string(after) != string(before) {
		t.Error("the retry changed known_hosts")
	}

	if err := os.WriteFile(known, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	wantRetry(t, s, "retry-key", RetryHostKey)
	if after, _ := os.ReadFile(known); len(after) != 0 {
		t.Error("the retry trusted an unknown host key")
	}
	wantUntouched(t, s, log, "retry-key")
}

func TestLiveRetryServerDownThenHangingUp(t *testing.T) {
	srv := newTestSSH(t, "retry-down")
	s, log := lostSession(t, srv)
	srv.Close()
	wantRetry(t, s, "retry-down", RetryUnreachable)

	// Something listens again, but hangs up before it speaks SSH.
	ln, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(srv.Host.Port)))
	if err != nil {
		t.Skipf("the port is taken: %v", err)
	}
	defer ln.Close()
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			c.Close()
		}
	}()
	wantRetry(t, s, "retry-down", RetryDropped)
	wantUntouched(t, s, log, "retry-down")
}

// A reconnect by hand that finds nobody leaves the host lost, so the retries can go on.
func TestLiveFailedReconnectStaysLost(t *testing.T) {
	srv := newTestSSH(t, "retry-again")
	s, log := lostSession(t, srv)
	srv.Close()
	if _, err := s.Reconnect("retry-again"); err == nil {
		t.Fatal("Reconnect to a closed port succeeded")
	}
	wantUntouched(t, s, log, "retry-again")
	wantRetry(t, s, "retry-again", RetryUnreachable)
}

func TestLiveRetryOnlyForALostConnection(t *testing.T) {
	srv := newTestSSH(t, "retry-gone")
	s, _, _ := connectTestSession(t, srv)
	wantRetry(t, s, "retry-gone", RetryGone)
	if err := s.Disconnect("retry-gone"); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}
	wantRetry(t, s, "retry-gone", RetryGone)
	if len(s.Status()) != 0 {
		t.Error("Retry reconnected a host the user disconnected")
	}
	if _, err := s.Retry("no-such-host"); err == nil {
		t.Error("Retry on an unknown alias succeeded")
	}
}

// silence makes srv accept connections without ever answering, and returns how to end that.
func silence(srv *testSSH) (taken func() int, speak func()) {
	hold := make(chan struct{})
	n := make(chan struct{}, 16)
	srv.SetConfig(func(c *ssh.ServerConfig) {
		c.NoClientAuth = true
		c.NoClientAuthCallback = func(ssh.ConnMetadata) (*ssh.Permissions, error) {
			n <- struct{}{}
			<-hold
			return nil, nil
		}
	})
	return func() int { return len(n) }, func() { close(hold) }
}

func TestLiveRetryGivesWay(t *testing.T) {
	for name, tc := range map[string]struct {
		act  func(s *SessionService, alias string) error
		want ConnStatus
	}{
		"cancel":     {func(s *SessionService, a string) error { s.CancelRetry(a); return nil }, StatusLost},
		"disconnect": {func(s *SessionService, a string) error { return s.Disconnect(a) }, ""},
	} {
		t.Run(name, func(t *testing.T) {
			srv := newTestSSH(t, "retry-way")
			s, _ := lostSession(t, srv)
			taken, speak := silence(srv)
			got := make(chan RetryResult, 1)
			go func() { r, _ := s.Retry("retry-way"); got <- r }()
			waitFor(t, "the attempt to reach the server", func() bool { return taken() == 1 })

			// One attempt at a time.
			wantRetry(t, s, "retry-way", RetryGone)

			if err := tc.act(s, "retry-way"); err != nil {
				t.Fatal(err)
			}
			select {
			case r := <-got:
				if r.Kind != RetryGone {
					t.Errorf("Retry = %+v, want gone", r)
				}
			case <-time.After(3 * time.Second):
				t.Fatal("the attempt did not end")
			}
			speak()
			time.Sleep(50 * time.Millisecond)
			if st := s.Status()["retry-way"]; st != tc.want {
				t.Errorf("Status = %q, want %q: the abandoned dial must not count", st, tc.want)
			}
		})
	}
}

func TestLiveManualReconnectWinsOverRetry(t *testing.T) {
	srv := newTestSSH(t, "retry-manual")
	s, _ := lostSession(t, srv)
	taken, speak := silence(srv)
	defer speak()
	got := make(chan RetryResult, 1)
	go func() { r, _ := s.Retry("retry-manual"); got <- r }()
	waitFor(t, "the attempt to reach the server", func() bool { return taken() == 1 })

	srv.SetConfig(func(c *ssh.ServerConfig) { c.NoClientAuthCallback = nil })
	if r, err := s.Reconnect("retry-manual"); err != nil || r.Kind != "ok" {
		t.Fatalf("Reconnect = %+v, %v; want ok", r, err)
	}
	if r := <-got; r.Kind != RetryGone {
		t.Errorf("Retry = %+v, want gone", r)
	}
	if st := s.Status()["retry-manual"]; st != StatusConnected {
		t.Errorf("Status = %q, want connected", st)
	}
}

// A server that hangs up once the last program has exited has not lost the shell.
func TestLiveExitBeforeHangUpIsNotCutOff(t *testing.T) {
	srv := newTestSSH(t, "retry-exit")
	srv.Exec = func(_ string, _ io.Reader, _, _ io.Writer) uint32 {
		time.AfterFunc(20*time.Millisecond, srv.DropConnections)
		return 0
	}
	s, _, log := connectTestSession(t, srv)
	id, err := s.OpenCommand("retry-exit", "menu", 80, 24)
	if err != nil {
		t.Fatalf("OpenCommand: %v", err)
	}
	_ = s.Resize(id, 80, 24)
	waitFor(t, "lost status", func() bool {
		got := liveConnStatuses(log, "retry-exit")
		return got[len(got)-1] == StatusLost
	})
	events := liveEvents(log, EventConn)
	if lost := events[len(events)-1].Data.(ConnEvent); len(lost.Shells) != 0 {
		t.Errorf("lost event = %+v, want no shells: it had exited", lost)
	}
	if ex, ok := liveExit(log, id); !ok || ex.Error != "" || liveExitCount(log, id) != 1 {
		t.Errorf("exit = %+v (%v), want one clean exit", ex, ok)
	}
}
