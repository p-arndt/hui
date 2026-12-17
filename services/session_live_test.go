package services

import (
	"encoding/base64"
	"strings"
	"testing"
	"time"
)

// liveEvents returns the logged events called name, in order.
func liveEvents(log *eventLog, name string) []loggedEvent {
	var out []loggedEvent
	for _, e := range log.All() {
		if e.Name == name {
			out = append(out, e)
		}
	}
	return out
}

// liveConnStatuses returns the conn:status values emitted for alias, in order.
func liveConnStatuses(log *eventLog, alias string) []ConnStatus {
	var out []ConnStatus
	for _, e := range liveEvents(log, EventConn) {
		if ev, ok := e.Data.(ConnEvent); ok && ev.Alias == alias {
			out = append(out, ev.Status)
		}
	}
	return out
}

// liveShellText returns the decoded shell output received so far for shell id.
func liveShellText(t *testing.T, log *eventLog, id string) string {
	t.Helper()
	var sb strings.Builder
	for _, e := range liveEvents(log, EventShellData) {
		d := e.Data.(ShellData)
		if d.ID != id {
			continue
		}
		b, err := base64.StdEncoding.DecodeString(d.Data)
		if err != nil {
			t.Fatalf("shell data is not base64: %v", err)
		}
		sb.Write(b)
	}
	return sb.String()
}

// liveExit returns the shell:exit event for shell id, if one was emitted.
func liveExit(log *eventLog, id string) (ShellExit, bool) {
	for _, e := range liveEvents(log, EventShellExit) {
		if ex := e.Data.(ShellExit); ex.ID == id {
			return ex, true
		}
	}
	return ShellExit{}, false
}

// liveExitCount counts the shell:exit events for shell id.
func liveExitCount(log *eventLog, id string) int {
	n := 0
	for _, e := range liveEvents(log, EventShellExit) {
		if ex := e.Data.(ShellExit); ex.ID == id {
			n++
		}
	}
	return n
}

func TestLiveConnectFirstContactNeedsTrust(t *testing.T) {
	srv := newTestSSH(t, "live-first")
	st := newTestStore(t)
	if _, err := st.Add(srv.Host); err != nil {
		t.Fatalf("add host: %v", err)
	}
	log := &eventLog{}
	s := newSessionService(st, log.add)
	t.Cleanup(func() { _ = s.ServiceShutdown() })

	r, err := s.Connect("live-first")
	if err != nil {
		t.Fatalf("Connect: %v", err)
	}
	if r.Kind != "hostkey" {
		t.Fatalf("Kind = %q, want hostkey", r.Kind)
	}
	if r.Fingerprint == "" || r.KeyType == "" || r.Hostname == "" {
		t.Errorf("hostkey result missing details: %+v", r)
	}
	if _, ok := s.Status()["live-first"]; ok {
		t.Error("Status reports a host that was never connected")
	}
	if got := liveConnStatuses(log, "live-first"); len(got) != 2 || got[0] != StatusConnecting || got[1] != StatusIdle {
		t.Errorf("conn events = %v, want [connecting idle]", got)
	}

	r, err = s.ConnectTrusting("live-first", r.Fingerprint)
	if err != nil {
		t.Fatalf("ConnectTrusting: %v", err)
	}
	if r.Kind != "ok" {
		t.Fatalf("ConnectTrusting Kind = %q, want ok", r.Kind)
	}
	if got := s.Status()["live-first"]; got != StatusConnected {
		t.Errorf("Status = %q, want connected", got)
	}
}

func TestLiveConnectAlreadyConnectedDoesNotRedial(t *testing.T) {
	srv := newTestSSH(t, "live-twice")
	s, _, log := connectTestSession(t, srv)

	before := len(liveConnStatuses(log, "live-twice"))
	r, err := s.Connect("live-twice")
	if err != nil || r.Kind != "ok" {
		t.Fatalf("second Connect = %+v, %v; want ok", r, err)
	}
	if after := len(liveConnStatuses(log, "live-twice")); after != before {
		t.Errorf("second Connect emitted %d conn events, want none (no redial)", after-before)
	}
}

func TestLiveConnectUnknownAlias(t *testing.T) {
	st := newTestStore(t)
	s := newSessionService(st, (&eventLog{}).add)
	if _, err := s.Connect("live-missing"); err == nil {
		t.Fatal("Connect on unknown alias succeeded")
	}
	if _, err := s.ConnectTrusting("live-missing", "SHA256:x"); err == nil {
		t.Fatal("ConnectTrusting on unknown alias succeeded")
	}
}

func TestLiveConnectRefusedReportsIdle(t *testing.T) {
	srv := newTestSSH(t, "live-refused")
	port := srv.Host.Port
	srv.Close()

	st := newTestStore(t)
	host := srv.Host
	host.Port = port
	if _, err := st.Add(host); err != nil {
		t.Fatalf("add host: %v", err)
	}
	log := &eventLog{}
	s := newSessionService(st, log.add)

	if _, err := s.Connect("live-refused"); err == nil {
		t.Fatal("Connect to a closed port succeeded")
	}
	if _, ok := s.Status()["live-refused"]; ok {
		t.Error("failed dial left a connection in Status")
	}
	got := liveConnStatuses(log, "live-refused")
	if len(got) == 0 || got[len(got)-1] != StatusIdle {
		t.Errorf("conn events = %v, want the last one idle", got)
	}
}

func TestLiveStatusConnected(t *testing.T) {
	srv := newTestSSH(t, "live-status")
	s, _, _ := connectTestSession(t, srv)
	if got := s.Status(); len(got) != 1 || got["live-status"] != StatusConnected {
		t.Errorf("Status = %v, want only live-status connected", got)
	}
}

func TestLiveShellEchoesOutput(t *testing.T) {
	srv := newTestSSH(t, "live-echo")
	s, _, log := connectTestSession(t, srv)

	id, err := s.OpenShell("live-echo", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}
	if err := s.Resize(id, 100, 30); err != nil {
		t.Fatalf("Resize: %v", err)
	}
	if err := s.Write(id, "hello\n"); err != nil {
		t.Fatalf("Write: %v", err)
	}
	waitFor(t, "echoed input", func() bool {
		return liveShellText(t, log, id) == "hello\n"
	})
}

func TestLiveShellOutputIsBase64Chunks(t *testing.T) {
	srv := newTestSSH(t, "live-b64")
	s, _, log := connectTestSession(t, srv)

	id, err := s.OpenShell("live-b64", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}
	_ = s.Resize(id, 80, 24)
	// Multi-byte UTF-8 must survive the base64 transport intact.
	if err := s.Write(id, "grüße ✓\n"); err != nil {
		t.Fatalf("Write: %v", err)
	}
	waitFor(t, "utf-8 echo", func() bool {
		return liveShellText(t, log, id) == "grüße ✓\n"
	})
}

func TestLiveWriteResizeUnknownShell(t *testing.T) {
	srv := newTestSSH(t, "live-unknown-shell")
	s, _, _ := connectTestSession(t, srv)
	if err := s.Resize("no-such-shell", 80, 24); err == nil {
		t.Error("Resize on unknown shell succeeded")
	}
}

func TestLiveCloseShellEmitsExitOnce(t *testing.T) {
	srv := newTestSSH(t, "live-close")
	s, _, log := connectTestSession(t, srv)

	id, err := s.OpenShell("live-close", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}
	if err := s.CloseShell(id); err != nil {
		t.Fatalf("CloseShell: %v", err)
	}
	ex, ok := liveExit(log, id)
	if !ok {
		t.Fatal("CloseShell emitted no shell:exit")
	}
	if ex.Error != "" {
		t.Errorf("user close reported error %q", ex.Error)
	}
	if err := s.CloseShell(id); err == nil {
		t.Error("second CloseShell succeeded")
	}
	if err := s.Write(id, "x"); err == nil {
		t.Error("Write to a closed shell succeeded")
	}
	// Give the shell's output goroutine time to end; it must not emit a second exit.
	time.Sleep(30 * time.Millisecond)
	if n := liveExitCount(log, id); n != 1 {
		t.Errorf("shell:exit emitted %d times, want 1", n)
	}
}

func TestLiveDisconnectClosesShellsAndConnection(t *testing.T) {
	srv := newTestSSH(t, "live-disc")
	s, _, log := connectTestSession(t, srv)

	id1, err := s.OpenShell("live-disc", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}
	id2, err := s.OpenShell("live-disc", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}

	if err := s.Disconnect("live-disc"); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}
	for _, id := range []string{id1, id2} {
		ex, ok := liveExit(log, id)
		if !ok {
			t.Errorf("shell %s: no shell:exit after Disconnect", id)
		} else if ex.Error != "" {
			t.Errorf("shell %s: Disconnect exit carries error %q", id, ex.Error)
		}
		if err := s.Write(id, "x"); err == nil {
			t.Errorf("shell %s still writable after Disconnect", id)
		}
	}
	if _, ok := s.Status()["live-disc"]; ok {
		t.Error("Status still lists a disconnected host")
	}
	got := liveConnStatuses(log, "live-disc")
	if len(got) == 0 || got[len(got)-1] != StatusIdle {
		t.Errorf("conn events = %v, want the last one idle", got)
	}
	if _, err := s.OpenShell("live-disc", 80, 24); err == nil {
		t.Error("OpenShell after Disconnect succeeded")
	}
}

func TestLiveDisconnectTwiceIsNoop(t *testing.T) {
	srv := newTestSSH(t, "live-disc2")
	s, _, log := connectTestSession(t, srv)
	if err := s.Disconnect("live-disc2"); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}
	before := len(liveConnStatuses(log, "live-disc2"))
	if err := s.Disconnect("live-disc2"); err != nil {
		t.Fatalf("second Disconnect: %v", err)
	}
	if after := len(liveConnStatuses(log, "live-disc2")); after != before {
		t.Errorf("second Disconnect emitted %d conn events, want none", after-before)
	}
}

func TestLiveLostConnectionEmitsLostAndExitsShells(t *testing.T) {
	srv := newTestSSH(t, "live-lost")
	s, _, log := connectTestSession(t, srv)

	id, err := s.OpenShell("live-lost", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}

	srv.DropConnections()

	waitFor(t, "lost status", func() bool {
		got := liveConnStatuses(log, "live-lost")
		return len(got) > 0 && got[len(got)-1] == StatusLost
	})
	waitFor(t, "shell exit after loss", func() bool {
		_, ok := liveExit(log, id)
		return ok
	})
	if got := s.Status()["live-lost"]; got != StatusLost {
		t.Errorf("Status = %q, want lost", got)
	}
	if err := s.Write(id, "x"); err == nil {
		t.Error("shell still writable after the connection was lost")
	}
	if _, err := s.OpenShell("live-lost", 80, 24); err == nil {
		t.Error("OpenShell on a lost connection succeeded")
	}
	if _, _, err := s.ListDir("live-lost", "/"); err == nil {
		t.Error("ListDir on a lost connection succeeded")
	}
	if _, err := s.Latency("live-lost"); err == nil {
		t.Error("Latency on a lost connection succeeded")
	}
}

func TestLiveReconnectAfterLoss(t *testing.T) {
	srv := newTestSSH(t, "live-recon")
	s, _, log := connectTestSession(t, srv)

	oldID, err := s.OpenShell("live-recon", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}

	srv.DropConnections()
	waitFor(t, "lost status", func() bool {
		return s.Status()["live-recon"] == StatusLost
	})

	r, err := s.Reconnect("live-recon")
	if err != nil {
		t.Fatalf("Reconnect: %v", err)
	}
	if r.Kind != "ok" {
		t.Fatalf("Reconnect Kind = %q, want ok", r.Kind)
	}
	if got := s.Status()["live-recon"]; got != StatusConnected {
		t.Errorf("Status after Reconnect = %q, want connected", got)
	}
	if err := s.Write(oldID, "x"); err == nil {
		t.Error("old shell came back after Reconnect; shells must be reopened by the frontend")
	}

	id, err := s.OpenShell("live-recon", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell after Reconnect: %v", err)
	}
	_ = s.Resize(id, 80, 24)
	if err := s.Write(id, "back\n"); err != nil {
		t.Fatalf("Write: %v", err)
	}
	waitFor(t, "echo on new shell", func() bool {
		return liveShellText(t, log, id) == "back\n"
	})
}

func TestLiveReconnectWhenAlreadyConnected(t *testing.T) {
	srv := newTestSSH(t, "live-recon-ok")
	s, _, log := connectTestSession(t, srv)

	before := len(liveConnStatuses(log, "live-recon-ok"))
	r, err := s.Reconnect("live-recon-ok")
	if err != nil || r.Kind != "ok" {
		t.Fatalf("Reconnect = %+v, %v; want ok", r, err)
	}
	if after := len(liveConnStatuses(log, "live-recon-ok")); after != before {
		t.Errorf("Reconnect on a live connection emitted %d conn events, want none", after-before)
	}
}

func TestLiveDisconnectedBeforeLossIsSilent(t *testing.T) {
	srv := newTestSSH(t, "live-silent")
	s, _, log := connectTestSession(t, srv)

	if err := s.Disconnect("live-silent"); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}
	srv.DropConnections()
	// Give the old watcher time to run; it must not report the dropped connection.
	time.Sleep(50 * time.Millisecond)

	// The watcher of the disconnected connection must not report it as lost.
	for _, st := range liveConnStatuses(log, "live-silent") {
		if st == StatusLost {
			t.Fatal("a disconnected connection later reported lost")
		}
	}
	if _, ok := s.Status()["live-silent"]; ok {
		t.Error("Status shows a connection after Disconnect and a drop")
	}
}

func TestLiveServiceShutdownDisconnectsAll(t *testing.T) {
	srv := newTestSSH(t, "live-shut")
	s, _, log := connectTestSession(t, srv)

	id, err := s.OpenShell("live-shut", 80, 24)
	if err != nil {
		t.Fatalf("OpenShell: %v", err)
	}
	if err := s.ServiceShutdown(); err != nil {
		t.Fatalf("ServiceShutdown: %v", err)
	}
	if _, ok := liveExit(log, id); !ok {
		t.Error("ServiceShutdown left the shell without a shell:exit")
	}
	if got := s.Status(); len(got) != 0 {
		t.Errorf("Status after shutdown = %v, want empty", got)
	}
}

func TestLiveLatencyOnLiveConnection(t *testing.T) {
	srv := newTestSSH(t, "live-lat")
	s, _, _ := connectTestSession(t, srv)

	ms, err := s.Latency("live-lat")
	if err != nil {
		t.Fatalf("Latency: %v", err)
	}
	if ms < 1 {
		t.Errorf("Latency = %dms, want at least 1", ms)
	}
}

func TestLiveListDirRoot(t *testing.T) {
	srv := newTestSSH(t, "live-dir")
	s, _, _ := connectTestSession(t, srv)

	dir, entries, err := s.ListDir("live-dir", "/")
	if err != nil {
		t.Fatalf("ListDir /: %v", err)
	}
	if dir != "/" {
		t.Errorf("resolved dir = %q, want /", dir)
	}
	if entries == nil {
		t.Error("ListDir returned nil entries, want an empty slice")
	}
	if _, _, err := s.ListDir("live-dir", "/live-no-such-dir"); err == nil {
		t.Error("ListDir on a missing directory succeeded")
	}
}

func TestLiveListDirHomeDefault(t *testing.T) {
	srv := newTestSSH(t, "live-home")
	s, _, _ := connectTestSession(t, srv)

	dir, _, err := s.ListDir("live-home", "")
	if err != nil {
		t.Fatalf("ListDir home: %v", err)
	}
	if dir == "" {
		t.Error("ListDir with empty dir resolved to an empty path")
	}
}
