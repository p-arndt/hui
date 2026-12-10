package services

import (
	"path/filepath"
	"testing"

	"github.com/p-arndt/hop/pkg/store"
)

// storeHost is a minimal host for tests that only need the alias to resolve.
func storeHost(alias string) store.Host {
	return store.Host{Alias: alias, HostName: alias + ".example.com", User: "root", Port: 22}
}

func newTestStore(t *testing.T) *store.Store {
	t.Helper()
	dir := t.TempDir()
	st, err := store.OpenAt(filepath.Join(dir, "hop.config"), filepath.Join(dir, "config.json"))
	if err != nil {
		t.Fatalf("OpenAt: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	return st
}

func TestTunnelsNotConnected(t *testing.T) {
	st := newTestStore(t)
	hostID, err := st.Add(storeHost("db"))
	if err != nil {
		t.Fatalf("add host: %v", err)
	}
	if _, err := st.AddForward(hostID, store.Forward{Kind: store.ForwardLocal, BindPort: 5433, TargetHost: "localhost", TargetPort: 5432}); err != nil {
		t.Fatalf("AddForward: %v", err)
	}
	if _, err := st.AddForward(hostID, store.Forward{Kind: store.ForwardRemote, BindPort: 9090, TargetHost: "localhost", TargetPort: 9090}); err != nil {
		t.Fatalf("AddForward: %v", err)
	}

	s := newSessionService(st, func(string, any) {})
	tuns, err := s.Tunnels("db")
	if err != nil {
		t.Fatalf("Tunnels: %v", err)
	}
	if tuns == nil || len(tuns) != 2 {
		t.Fatalf("Tunnels = %#v, want 2 entries", tuns)
	}
	for _, ti := range tuns {
		if ti.Running || ti.Listen != "" || ti.Error != "" {
			t.Errorf("unconnected tunnel reports state: %+v", ti)
		}
		if ti.Alias != "db" || ti.Forward.ID == 0 {
			t.Errorf("tunnel missing alias or id: %+v", ti)
		}
	}

	if _, err := s.Tunnels("nope"); err == nil {
		t.Fatal("Tunnels on unknown alias succeeded")
	}
}

func TestTunnelsNeverNilWithoutForwards(t *testing.T) {
	st := newTestStore(t)
	if _, err := st.Add(storeHost("bare")); err != nil {
		t.Fatalf("add host: %v", err)
	}
	s := newSessionService(st, func(string, any) {})
	tuns, err := s.Tunnels("bare")
	if err != nil || tuns == nil || len(tuns) != 0 {
		t.Fatalf("Tunnels = %#v, %v; want empty non-nil", tuns, err)
	}
}

func TestUnconnectedOperationsError(t *testing.T) {
	st := newTestStore(t)
	hostID, err := st.Add(storeHost("db"))
	if err != nil {
		t.Fatalf("add host: %v", err)
	}
	fid, err := st.AddForward(hostID, store.Forward{Kind: store.ForwardLocal, BindPort: 5433, TargetHost: "localhost", TargetPort: 5432})
	if err != nil {
		t.Fatalf("AddForward: %v", err)
	}
	s := newSessionService(st, func(string, any) {})

	if err := s.StartTunnel("db", fid); err == nil {
		t.Error("StartTunnel on unconnected alias succeeded")
	}
	if err := s.StartTunnel("nope", fid); err == nil {
		t.Error("StartTunnel on unknown alias succeeded")
	}
	if _, err := s.Latency("db"); err == nil {
		t.Error("Latency on unconnected alias succeeded")
	}
	if _, err := s.OpenCommand("db", "vim /etc/hosts", 80, 24); err == nil {
		t.Error("OpenCommand on unconnected alias succeeded")
	}
	if _, err := s.OpenCommand("db", "   ", 80, 24); err == nil {
		t.Error("OpenCommand accepted an empty command")
	}
	if _, err := s.OpenShell("db", 80, 24); err == nil {
		t.Error("OpenShell on unconnected alias succeeded")
	}
	// Stopping something that is not running is a no-op, not an error.
	if err := s.StopTunnel("db", fid); err != nil {
		t.Errorf("StopTunnel when not running: %v", err)
	}
}

func TestReconnectUnknownAlias(t *testing.T) {
	st := newTestStore(t)
	s := newSessionService(st, func(string, any) {})
	if _, err := s.Reconnect("nope"); err == nil {
		t.Fatal("Reconnect on unknown alias succeeded")
	}
}

func TestDisconnectWithoutConnectionIsNoop(t *testing.T) {
	st := newTestStore(t)
	s := newSessionService(st, func(string, any) {})
	if err := s.Disconnect("nope"); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}
}
