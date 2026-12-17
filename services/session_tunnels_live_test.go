package services

import (
	"bytes"
	"io"
	"net"
	"testing"
	"time"

	"github.com/p-arndt/hop/pkg/store"
)

// tunLiveEcho starts a TCP echo server on 127.0.0.1:0 and returns its port. It stops with the test.
func tunLiveEcho(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("echo listen: %v", err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				defer c.Close()
				_, _ = io.Copy(c, c)
			}()
		}
	}()
	return ln.Addr().(*net.TCPAddr).Port
}

// tunLiveFreePort returns a loopback port that nothing listens on right now.
func tunLiveFreePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("free port: %v", err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	ln.Close()
	return port
}

// tunLiveAddForward stores a forward on alias straight in the store and returns its id.
func tunLiveAddForward(t *testing.T, st *store.Store, alias string, kind store.ForwardKind, bindPort, targetPort int) int64 {
	t.Helper()
	h, ok, err := st.HostByAlias(alias)
	if err != nil || !ok {
		t.Fatalf("host %q: ok=%v err=%v", alias, ok, err)
	}
	id, err := st.AddForward(h.ID, store.Forward{
		Kind:       kind,
		BindHost:   "127.0.0.1",
		BindPort:   bindPort,
		TargetHost: "127.0.0.1",
		TargetPort: targetPort,
	})
	if err != nil {
		t.Fatalf("AddForward: %v", err)
	}
	return id
}

// tunLiveTunnelEvents returns the tunnel:status events so far.
func tunLiveTunnelEvents(log *eventLog) []TunnelInfo {
	var out []TunnelInfo
	for _, e := range log.All() {
		if e.Name != EventTunnel {
			continue
		}
		if ti, ok := e.Data.(TunnelInfo); ok {
			out = append(out, ti)
		}
	}
	return out
}

// tunLiveState returns the Tunnels view of forward id on alias.
func tunLiveState(t *testing.T, s *SessionService, alias string, id int64) TunnelInfo {
	t.Helper()
	list, err := s.Tunnels(alias)
	if err != nil {
		t.Fatalf("Tunnels: %v", err)
	}
	for _, ti := range list {
		if ti.Forward.ID == id {
			return ti
		}
	}
	t.Fatalf("forward %d not listed", id)
	return TunnelInfo{}
}

// tunLiveRoundTrip dials addr, sends msg and checks the echo comes back.
func tunLiveRoundTrip(t *testing.T, addr string, msg string) {
	t.Helper()
	c, err := net.DialTimeout("tcp", addr, 3*time.Second)
	if err != nil {
		t.Fatalf("dial tunnel %s: %v", addr, err)
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(5 * time.Second))
	if _, err := io.WriteString(c, msg); err != nil {
		t.Fatalf("write: %v", err)
	}
	got := make([]byte, len(msg))
	if _, err := io.ReadFull(c, got); err != nil {
		t.Fatalf("read echo: %v", err)
	}
	if !bytes.Equal(got, []byte(msg)) {
		t.Fatalf("echo = %q, want %q", got, msg)
	}
}

// tunLiveRefused reports whether nothing accepts connections on addr any more.
func tunLiveRefused(addr string) bool {
	c, err := net.DialTimeout("tcp", addr, time.Second)
	if err != nil {
		return true
	}
	c.Close()
	return false
}

func TestTunnelLiveLocalForwardCarriesTraffic(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	bind := tunLiveFreePort(t)
	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, bind, echo)

	if err := s.StartTunnel("live", id); err != nil {
		t.Fatalf("StartTunnel: %v", err)
	}
	state := tunLiveState(t, s, "live", id)
	if !state.Running || state.Error != "" {
		t.Fatalf("after start: %+v, want running without error", state)
	}
	if state.Listen == "" {
		t.Fatal("running tunnel reports no listen address")
	}
	tunLiveRoundTrip(t, state.Listen, "hello through the tunnel")

	evs := tunLiveTunnelEvents(log)
	if len(evs) != 1 || !evs[0].Running || evs[0].Listen != state.Listen || evs[0].Forward.ID != id {
		t.Fatalf("tunnel events after start = %+v, want one running event for %d", evs, id)
	}
}

func TestTunnelLiveStartTwiceKeepsRunningTunnel(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, tunLiveFreePort(t), echo)
	if err := s.StartTunnel("live", id); err != nil {
		t.Fatalf("first StartTunnel: %v", err)
	}
	first := tunLiveState(t, s, "live", id).Listen

	if err := s.StartTunnel("live", id); err != nil {
		t.Fatalf("second StartTunnel on a running tunnel: %v", err)
	}
	if got := tunLiveState(t, s, "live", id).Listen; got != first {
		t.Fatalf("second start changed listen address %q -> %q", first, got)
	}
	tunLiveRoundTrip(t, first, "still alive")

	running := 0
	for _, ev := range tunLiveTunnelEvents(log) {
		if ev.Running {
			running++
		}
	}
	if running != 1 {
		t.Fatalf("running events = %d, want 1 (second start must not emit again)", running)
	}
}

func TestTunnelLiveStopClosesListener(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, tunLiveFreePort(t), echo)
	if err := s.StartTunnel("live", id); err != nil {
		t.Fatalf("StartTunnel: %v", err)
	}
	addr := tunLiveState(t, s, "live", id).Listen
	tunLiveRoundTrip(t, addr, "before stop")

	if err := s.StopTunnel("live", id); err != nil {
		t.Fatalf("StopTunnel: %v", err)
	}
	if state := tunLiveState(t, s, "live", id); state.Running || state.Error != "" {
		t.Fatalf("after stop: %+v, want stopped without error", state)
	}
	if !tunLiveRefused(addr) {
		t.Fatal("listener still accepts connections after StopTunnel")
	}

	evs := tunLiveTunnelEvents(log)
	last := evs[len(evs)-1]
	if last.Running || last.Error != "" || last.Forward.ID != id {
		t.Fatalf("last tunnel event = %+v, want a stopped event without error", last)
	}
}

func TestTunnelLiveStopWhenNotRunningIsNoop(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, tunLiveFreePort(t), echo)
	if err := s.StopTunnel("live", id); err != nil {
		t.Fatalf("StopTunnel on a stopped forward: %v", err)
	}
	if err := s.StopTunnel("live", id+1000); err != nil {
		t.Fatalf("StopTunnel on an unknown forward: %v", err)
	}
	if evs := tunLiveTunnelEvents(log); len(evs) != 0 {
		t.Fatalf("stopping an idle tunnel emitted %+v, want nothing", evs)
	}
}

func TestTunnelLiveStartUnknownForwardFails(t *testing.T) {
	srv := newTestSSH(t, "live")
	s, _, log := connectTestSession(t, srv)

	if err := s.StartTunnel("live", 424242); err == nil {
		t.Fatal("StartTunnel on a forward that does not exist succeeded")
	}
	if evs := tunLiveTunnelEvents(log); len(evs) != 0 {
		t.Fatalf("unknown forward emitted %+v, want nothing", evs)
	}
}

func TestTunnelLiveBindPortTakenRecordsError(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	// Hold the port so the forward cannot bind it.
	holder, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("hold port: %v", err)
	}
	bind := holder.Addr().(*net.TCPAddr).Port
	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, bind, echo)

	if err := s.StartTunnel("live", id); err == nil {
		holder.Close()
		t.Fatal("StartTunnel succeeded on a port that is taken")
	}
	state := tunLiveState(t, s, "live", id)
	if state.Running || state.Error == "" {
		t.Fatalf("after failed start: %+v, want not running with an error", state)
	}

	evs := tunLiveTunnelEvents(log)
	if len(evs) != 1 || evs[0].Error == "" || evs[0].Running || evs[0].Forward.ID != id {
		t.Fatalf("events after failed start = %+v, want one error event", evs)
	}

	// Once the port is free, a retry starts the tunnel and clears the recorded error.
	holder.Close()
	if err := s.StartTunnel("live", id); err != nil {
		t.Fatalf("retry StartTunnel: %v", err)
	}
	state = tunLiveState(t, s, "live", id)
	if !state.Running || state.Error != "" {
		t.Fatalf("after retry: %+v, want running with the error cleared", state)
	}
	tunLiveRoundTrip(t, state.Listen, "retried")
}

func TestTunnelLiveStopClearsRecordedError(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, _ := connectTestSession(t, srv)

	holder, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("hold port: %v", err)
	}
	defer holder.Close()
	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, holder.Addr().(*net.TCPAddr).Port, echo)
	if err := s.StartTunnel("live", id); err == nil {
		t.Fatal("StartTunnel succeeded on a taken port")
	}

	if err := s.StopTunnel("live", id); err != nil {
		t.Fatalf("StopTunnel: %v", err)
	}
	if state := tunLiveState(t, s, "live", id); state.Error != "" {
		t.Fatalf("StopTunnel kept error %q, want it cleared", state.Error)
	}
}

func TestTunnelLiveRemoteForwardFailsCleanly(t *testing.T) {
	// The test server does not implement tcpip-forward, so a remote forward must fail and be
	// recorded as such rather than appear running.
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	id := tunLiveAddForward(t, st, "live", store.ForwardRemote, tunLiveFreePort(t), echo)
	if err := s.StartTunnel("live", id); err == nil {
		t.Fatal("remote forward started against a server without tcpip-forward")
	}
	state := tunLiveState(t, s, "live", id)
	if state.Running || state.Error == "" {
		t.Fatalf("remote forward state %+v, want not running with an error", state)
	}
	evs := tunLiveTunnelEvents(log)
	if len(evs) != 1 || evs[0].Error == "" {
		t.Fatalf("events = %+v, want one error event", evs)
	}
}

func TestTunnelLiveDisconnectStopsTunnels(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	id1 := tunLiveAddForward(t, st, "live", store.ForwardLocal, tunLiveFreePort(t), echo)
	id2 := tunLiveAddForward(t, st, "live", store.ForwardLocal, tunLiveFreePort(t), echo)
	for _, id := range []int64{id1, id2} {
		if err := s.StartTunnel("live", id); err != nil {
			t.Fatalf("StartTunnel %d: %v", id, err)
		}
	}
	addr1 := tunLiveState(t, s, "live", id1).Listen
	addr2 := tunLiveState(t, s, "live", id2).Listen

	if err := s.Disconnect("live"); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}

	stopped := map[int64]bool{}
	for _, ev := range tunLiveTunnelEvents(log) {
		if !ev.Running && ev.Error == "" {
			stopped[ev.Forward.ID] = true
		}
	}
	if !stopped[id1] || !stopped[id2] {
		t.Fatalf("Disconnect emitted stop events for %v, want both %d and %d", stopped, id1, id2)
	}
	if !tunLiveRefused(addr1) || !tunLiveRefused(addr2) {
		t.Fatal("tunnel listeners still accept connections after Disconnect")
	}
	for _, id := range []int64{id1, id2} {
		if state := tunLiveState(t, s, "live", id); state.Running {
			t.Fatalf("forward %d still running after Disconnect: %+v", id, state)
		}
	}
}

func TestTunnelLiveReconnectRestartsTunnelsAfterDisconnect(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, _ := connectTestSession(t, srv)

	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, tunLiveFreePort(t), echo)
	if err := s.StartTunnel("live", id); err != nil {
		t.Fatalf("StartTunnel: %v", err)
	}
	if err := s.Disconnect("live"); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}

	res, err := s.Reconnect("live")
	if err != nil || res.Kind != "ok" {
		t.Fatalf("Reconnect = %+v, %v; want ok", res, err)
	}
	state := tunLiveState(t, s, "live", id)
	if !state.Running {
		t.Fatalf("tunnel not restarted by Reconnect: %+v", state)
	}
	tunLiveRoundTrip(t, state.Listen, "back again")
}

func TestTunnelLiveLostConnectionDetachesAndReconnectRestarts(t *testing.T) {
	srv := newTestSSH(t, "live")
	echo := tunLiveEcho(t)
	s, st, log := connectTestSession(t, srv)

	id := tunLiveAddForward(t, st, "live", store.ForwardLocal, tunLiveFreePort(t), echo)
	if err := s.StartTunnel("live", id); err != nil {
		t.Fatalf("StartTunnel: %v", err)
	}
	oldAddr := tunLiveState(t, s, "live", id).Listen

	srv.DropConnections()
	waitFor(t, "tunnel detached after the connection was lost", func() bool {
		return !tunLiveState(t, s, "live", id).Running
	})
	if !tunLiveRefused(oldAddr) {
		t.Fatal("listener of a lost connection still accepts connections")
	}
	// A lost connection is not a tunnel failure: no error may be reported for it.
	for _, ev := range tunLiveTunnelEvents(log) {
		if ev.Error != "" {
			t.Fatalf("lost connection reported a tunnel error: %+v", ev)
		}
	}

	if _, err := s.Reconnect("live"); err != nil {
		t.Fatalf("Reconnect: %v", err)
	}
	state := tunLiveState(t, s, "live", id)
	if !state.Running {
		t.Fatalf("tunnel not restarted after reconnect: %+v", state)
	}
	tunLiveRoundTrip(t, state.Listen, "after the outage")
}
