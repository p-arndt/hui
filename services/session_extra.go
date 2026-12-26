package services

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/p-arndt/hop/pkg/sshx"
	"github.com/p-arndt/hop/pkg/store"
)

// Reconnect re-dials a host whose connection is lost (or idle) and restarts the tunnels that
// were running. Shells are not restored here: the frontend reopens its tabs via OpenShell.
func (s *SessionService) Reconnect(alias string) (ConnectResult, error) {
	s.mu.Lock()
	c := s.conns[alias]
	if c != nil && c.status == StatusConnected {
		s.mu.Unlock()
		return ConnectResult{Kind: "ok"}, nil
	}
	wanted := s.lastRunning[alias]
	var stale *sshx.Client
	lost := c != nil && c.status == StatusLost
	if lost {
		// The watcher already detached the lost connection's tunnels and shells; drop the entry so dial starts fresh.
		delete(s.conns, alias)
		c.cancel()
		stale = c.client
	}
	s.mu.Unlock()

	if stale != nil {
		stale.Close()
	}
	res, err := s.dial(alias, "", false, wanted, lost)
	if err != nil || res.Kind != "ok" {
		return res, err
	}
	s.restartTunnels(alias)
	return res, nil
}

// restartTunnels starts the tunnels alias's connection is to bring back (conn.wanted).
func (s *SessionService) restartTunnels(alias string) {
	s.mu.Lock()
	var ids []int64
	if c := s.conns[alias]; c != nil {
		ids = slices.Sorted(maps.Keys(c.wanted))
	}
	s.mu.Unlock()
	for _, id := range ids {
		// Failures are recorded on the tunnel by startTunnel; a restart error must not fail the reconnect.
		_ = s.startTunnel(alias, id)
	}
}

// OpenCommand runs cmd on a pty on alias's connection (e.g. `vim '/etc/hosts'`) and returns a
// shell id; it behaves exactly like OpenShell (shell:data / shell:exit, Write, Resize, CloseShell).
func (s *SessionService) OpenCommand(alias, cmd string, cols, rows int) (string, error) {
	if strings.TrimSpace(cmd) == "" {
		return "", errors.New("command can't be empty")
	}
	return s.openPTY(alias, func(client *sshx.Client) (*sshx.Session, error) {
		return client.Command(cmd, cols, rows)
	})
}

// Latency measures one keepalive round trip on alias's connection, in milliseconds.
func (s *SessionService) Latency(alias string) (int, error) {
	s.mu.Lock()
	c := s.conns[alias]
	if c == nil || c.status != StatusConnected {
		s.mu.Unlock()
		return 0, fmt.Errorf("not connected to %q", alias)
	}
	client := c.client
	s.mu.Unlock()

	d, err := client.RoundTrip()
	if err != nil {
		return 0, err
	}
	ms := int(d.Milliseconds())
	if ms < 1 {
		ms = 1
	}
	return ms, nil
}

// Tunnels lists alias's forwards with their live state (never nil).
func (s *SessionService) Tunnels(alias string) ([]TunnelInfo, error) {
	h, ok, err := s.st.HostByAlias(alias)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, fmt.Errorf("unknown host %q", alias)
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.conns[alias]
	out := make([]TunnelInfo, 0, len(h.Forwards))
	for _, f := range h.Forwards {
		info := TunnelInfo{Alias: alias, Forward: toForwardDTO(f)}
		if c != nil {
			if tun := c.tunnels[f.ID]; tun != nil {
				info.Running = true
				info.Listen = tun.ListenAddr().String()
			}
			info.Error = c.tunnelErr[f.ID]
		}
		out = append(out, info)
	}
	return out, nil
}

// StartTunnel starts forward id on alias's connection (must be connected). Emits tunnel:status.
func (s *SessionService) StartTunnel(alias string, id int64) error {
	return s.startTunnel(alias, id)
}

// startTunnel starts a forward on the current connection. A failure to bind or to request the
// remote listener is recorded on the connection (and emitted) as well as returned.
func (s *SessionService) startTunnel(alias string, id int64) error {
	h, ok, err := s.st.HostByAlias(alias)
	if err != nil {
		return err
	}
	if !ok {
		return fmt.Errorf("unknown host %q", alias)
	}
	var def store.Forward
	found := false
	for _, f := range h.Forwards {
		if f.ID == id {
			def, found = f, true
			break
		}
	}
	if !found {
		s.mu.Lock()
		if c := s.conns[alias]; c != nil {
			delete(c.wanted, id)
		}
		s.mu.Unlock()
		return fmt.Errorf("no such forward %d on %q", id, alias)
	}

	s.mu.Lock()
	c := s.conns[alias]
	if c == nil || c.status != StatusConnected {
		s.mu.Unlock()
		return fmt.Errorf("not connected to %q", alias)
	}
	if c.tunnels[id] != nil {
		s.mu.Unlock()
		return nil
	}
	client := c.client
	s.mu.Unlock()

	tun, err := client.StartForward(def)
	if err != nil {
		s.mu.Lock()
		if c.tunnels[id] != nil {
			// A concurrent start already runs this forward; its state is the one to keep.
			s.mu.Unlock()
			return nil
		}
		if s.conns[alias] == c {
			c.tunnelErr[id] = err.Error()
		}
		s.mu.Unlock()
		s.send(EventTunnel, TunnelInfo{Alias: alias, Forward: toForwardDTO(def), Error: err.Error()})
		return err
	}

	s.mu.Lock()
	if s.conns[alias] != c || c.status != StatusConnected {
		s.mu.Unlock()
		tun.Close()
		return fmt.Errorf("connection to %q lost while starting tunnel", alias)
	}
	if c.tunnels[id] != nil {
		// A concurrent start won the race; keep theirs.
		s.mu.Unlock()
		tun.Close()
		return nil
	}
	c.tunnels[id] = tun
	delete(c.tunnelErr, id)
	delete(c.wanted, id)
	s.mu.Unlock()

	s.send(EventTunnel, TunnelInfo{
		Alias:   alias,
		Forward: toForwardDTO(def),
		Running: true,
		Listen:  tun.ListenAddr().String(),
	})
	go s.awaitTunnel(alias, c, client, id, tun)
	return nil
}

// lostGrace is how long a tunnel that failed on its own waits for its connection to report
// lost, since a remote listener dies together with the connection and watch must detach it.
const lostGrace = 2 * time.Second

// awaitTunnel reports a tunnel whose listener stopped on its own. A tunnel that was stopped,
// or detached by a disconnect, is no longer registered and is reported by whoever removed it.
// If the connection is gone, watch detaches the tunnel instead so Reconnect can restart it.
func (s *SessionService) awaitTunnel(alias string, c *conn, client *sshx.Client, id int64, tun *sshx.Tunnel) {
	<-tun.Done()
	errStr := ""
	if err := tun.Err(); err != nil {
		errStr = err.Error()
		select {
		case <-client.Lost():
		case <-time.After(lostGrace):
		}
	}

	s.mu.Lock()
	if c.tunnels[id] != tun || client.IsLost() {
		s.mu.Unlock()
		return
	}
	delete(c.tunnels, id)
	if errStr != "" {
		c.tunnelErr[id] = errStr
	}
	s.mu.Unlock()

	s.send(EventTunnel, TunnelInfo{Alias: alias, Forward: toForwardDTO(tun.Definition()), Error: errStr})
}

// StopTunnel stops forward id. Emits tunnel:status.
func (s *SessionService) StopTunnel(alias string, id int64) error {
	s.mu.Lock()
	c := s.conns[alias]
	if c == nil {
		// Nothing can be running without a connection, so stopping is already done.
		s.mu.Unlock()
		return nil
	}
	delete(c.wanted, id)
	tun := c.tunnels[id]
	if tun == nil {
		// Not running: this only clears a recorded failure, if any.
		delete(c.tunnelErr, id)
		s.mu.Unlock()
		return nil
	}
	delete(c.tunnels, id)
	delete(c.tunnelErr, id)
	s.mu.Unlock()

	tun.Close()
	s.send(EventTunnel, TunnelInfo{Alias: alias, Forward: toForwardDTO(tun.Definition())})
	return nil
}

// takeTunnelsLocked detaches every running tunnel of c, sorted by forward id, and remembers their
// ids and the wanted ones as alias's lastRunning so Reconnect can restart them. A connection that
// was not connected (lost or still dialing) keeps the lastRunning it already has when it has no
// tunnels left.
// Caller holds s.mu; close the result with stopTunnels after releasing it.
func (s *SessionService) takeTunnelsLocked(alias string, c *conn) []*sshx.Tunnel {
	out := make([]*sshx.Tunnel, 0, len(c.tunnels))
	for _, id := range slices.Sorted(maps.Keys(c.tunnels)) {
		out = append(out, c.tunnels[id])
		c.wanted[id] = true
	}
	ids := slices.Sorted(maps.Keys(c.wanted))
	c.tunnels = make(map[int64]*sshx.Tunnel)
	if len(ids) > 0 {
		s.lastRunning[alias] = ids
	} else if c.status == StatusConnected {
		delete(s.lastRunning, alias)
	}
	return out
}

// stopTunnels closes tunnels taken by takeTunnelsLocked and emits each as stopped. Call without s.mu held.
func (s *SessionService) stopTunnels(alias string, tuns []*sshx.Tunnel) {
	for _, tun := range tuns {
		tun.Close()
		s.send(EventTunnel, TunnelInfo{Alias: alias, Forward: toForwardDTO(tun.Definition())})
	}
}
