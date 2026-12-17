package services

import (
	"path/filepath"
	"testing"

	"github.com/p-arndt/hop/pkg/store"
)

func newTestHostService(t *testing.T) (*HostService, *store.Store) {
	t.Helper()
	dir := t.TempDir()
	st, err := store.OpenAt(filepath.Join(dir, "hop.config"), filepath.Join(dir, "config.json"))
	if err != nil {
		t.Fatalf("OpenAt: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	return NewHostService(st), st
}

func TestHostsAddAndList(t *testing.T) {
	svc, _ := newTestHostService(t)

	if err := svc.Save(Host{Alias: "web", HostName: "web.example.com", User: "root", Port: 2222}, ""); err != nil {
		t.Fatalf("add: %v", err)
	}
	hosts, err := svc.List()
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(hosts) != 1 {
		t.Fatalf("want 1 host, got %d", len(hosts))
	}
	if hosts[0].Alias != "web" || hosts[0].HostName != "web.example.com" || hosts[0].Port != 2222 {
		t.Fatalf("unexpected host: %+v", hosts[0])
	}
	if hosts[0].Tags == nil {
		t.Fatalf("Tags must not be nil")
	}
}

func TestHostsAddDuplicateErrors(t *testing.T) {
	svc, _ := newTestHostService(t)

	if err := svc.Save(Host{Alias: "web", HostName: "a.example.com"}, ""); err != nil {
		t.Fatalf("first add: %v", err)
	}
	if err := svc.Save(Host{Alias: "web", HostName: "b.example.com"}, ""); err == nil {
		t.Fatalf("duplicate add should fail")
	}
}

func TestHostsSaveValidation(t *testing.T) {
	svc, _ := newTestHostService(t)

	if err := svc.Save(Host{Alias: "  ", HostName: "a.example.com"}, ""); err == nil {
		t.Fatalf("empty alias should fail")
	}
	if err := svc.Save(Host{Alias: "web", HostName: ""}, ""); err == nil {
		t.Fatalf("empty hostname should fail")
	}
}

func TestHostsRenameViaSave(t *testing.T) {
	svc, _ := newTestHostService(t)

	if err := svc.Save(Host{Alias: "old", HostName: "h.example.com"}, ""); err != nil {
		t.Fatalf("add: %v", err)
	}
	if err := svc.Save(Host{Alias: "new", HostName: "h.example.com"}, "old"); err != nil {
		t.Fatalf("rename: %v", err)
	}
	hosts, _ := svc.List()
	if len(hosts) != 1 || hosts[0].Alias != "new" {
		t.Fatalf("want single host 'new', got %+v", hosts)
	}
}

// The startup command reaches the store and comes back, and an edit can clear it.
func TestHostsStartupCommandRoundTrips(t *testing.T) {
	svc, _ := newTestHostService(t)

	const cmd = "tmux new -A -s main"
	if err := svc.Save(Host{Alias: "web", HostName: "web.example.com", StartupCommand: cmd}, ""); err != nil {
		t.Fatalf("add: %v", err)
	}
	if hosts, _ := svc.List(); len(hosts) != 1 || hosts[0].StartupCommand != cmd {
		t.Fatalf("after add, hosts = %+v, want StartupCommand %q", hosts, cmd)
	}
	if err := svc.Save(Host{Alias: "web", HostName: "web.example.com"}, "web"); err != nil {
		t.Fatalf("edit: %v", err)
	}
	if hosts, _ := svc.List(); len(hosts) != 1 || hosts[0].StartupCommand != "" {
		t.Fatalf("after clearing, hosts = %+v, want no StartupCommand", hosts)
	}
}

func TestHostsUpdateKeepsForwards(t *testing.T) {
	svc, st := newTestHostService(t)

	if err := svc.Save(Host{Alias: "db", HostName: "db.example.com", Port: 22}, ""); err != nil {
		t.Fatalf("add: %v", err)
	}
	stored, ok, err := st.HostByAlias("db")
	if err != nil || !ok {
		t.Fatalf("HostByAlias: ok=%v err=%v", ok, err)
	}
	if _, err := st.AddForward(stored.ID, store.Forward{Kind: store.ForwardLocal, BindPort: 15432, TargetHost: "localhost", TargetPort: 5432}); err != nil {
		t.Fatalf("AddForward: %v", err)
	}

	if err := svc.Save(Host{Alias: "db", HostName: "db2.example.com", Port: 2200, User: "admin"}, "db"); err != nil {
		t.Fatalf("update: %v", err)
	}
	after, ok, err := st.HostByAlias("db")
	if err != nil || !ok {
		t.Fatalf("HostByAlias after update: ok=%v err=%v", ok, err)
	}
	if after.HostName != "db2.example.com" || after.Port != 2200 || after.User != "admin" {
		t.Fatalf("update not applied: %+v", after)
	}
	if after.ID != stored.ID {
		t.Fatalf("ID changed: %d -> %d", stored.ID, after.ID)
	}
	if len(after.Forwards) != 1 || after.Forwards[0].BindPort != 15432 {
		t.Fatalf("forwards lost on update: %+v", after.Forwards)
	}
}

func TestHostsUpdateMissingOriginalErrors(t *testing.T) {
	svc, _ := newTestHostService(t)

	if err := svc.Save(Host{Alias: "x", HostName: "x.example.com"}, "ghost"); err == nil {
		t.Fatalf("updating a missing host should fail")
	}
}

func TestHostsDelete(t *testing.T) {
	svc, _ := newTestHostService(t)

	if err := svc.Save(Host{Alias: "gone", HostName: "g.example.com"}, ""); err != nil {
		t.Fatalf("add: %v", err)
	}
	if err := svc.Delete("gone"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	hosts, _ := svc.List()
	if len(hosts) != 0 {
		t.Fatalf("want no hosts after delete, got %+v", hosts)
	}
}

func TestHostsListNeverNil(t *testing.T) {
	svc, _ := newTestHostService(t)

	hosts, err := svc.List()
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if hosts == nil {
		t.Fatalf("List must return a non-nil slice for an empty store")
	}
	if len(hosts) != 0 {
		t.Fatalf("want empty list, got %d", len(hosts))
	}
}

func TestApplyOrder(t *testing.T) {
	svc, _ := newTestHostService(t)
	for _, a := range []string{"a", "b", "c", "d"} {
		if err := svc.Save(Host{Alias: a, HostName: a + ".example", Group: "prod"}, ""); err != nil {
			t.Fatalf("add %s: %v", a, err)
		}
	}
	for _, a := range []string{"a", "b", "c"} {
		if err := svc.SetPinned(a, true); err != nil {
			t.Fatal(err)
		}
	}
	if err := svc.AddFolder("lab"); err != nil {
		t.Fatal(err)
	}
	err := svc.ApplyOrder(OrderUpdate{
		Folders: []string{"lab", "prod"},
		Pinned:  []string{"c", "a", "b"},
		Groups:  map[string][]string{"lab": {"d"}},
	})
	if err != nil {
		t.Fatalf("ApplyOrder: %v", err)
	}
	if got := svc.Folders(); len(got) != 2 || got[0] != "lab" || got[1] != "prod" {
		t.Fatalf("folders = %v", got)
	}
	hosts, _ := svc.List()
	var pinned []string
	for _, h := range hosts {
		if h.Pinned {
			pinned = append(pinned, h.Alias)
		}
		if h.Alias == "d" && (h.Group != "lab" || h.Order != 1) {
			t.Fatalf("d = group %q order %d", h.Group, h.Order)
		}
	}
	if len(pinned) != 3 || pinned[0] != "c" || pinned[1] != "a" || pinned[2] != "b" {
		t.Fatalf("pinned = %v", pinned)
	}
	// A bad pinned list must not leave the folder part written.
	if err := svc.ApplyOrder(OrderUpdate{Folders: []string{"prod", "lab"}, Pinned: []string{"d"}}); err == nil {
		t.Fatal("pin order with an unpinned host: want error")
	}
	if got := svc.Folders(); got[0] != "lab" {
		t.Fatalf("failed update changed the folders: %v", got)
	}
}

// OpenInVSCode launches only for a saved host and drops a directory with control bytes.
func TestHostsOpenInVSCode(t *testing.T) {
	svc, _ := newTestHostService(t)
	if err := svc.Save(Host{Alias: "web", HostName: "web.example.com"}, ""); err != nil {
		t.Fatalf("add: %v", err)
	}
	var gotAlias, gotDir string
	calls := 0
	prev := openVSCode
	openVSCode = func(alias, dir string) error { calls++; gotAlias, gotDir = alias, dir; return nil }
	t.Cleanup(func() { openVSCode = prev })

	if err := svc.OpenInVSCode("web", "/srv/app"); err != nil {
		t.Fatalf("OpenInVSCode: %v", err)
	}
	if gotAlias != "web" || gotDir != "/srv/app" {
		t.Fatalf("launched (%q, %q), want (web, /srv/app)", gotAlias, gotDir)
	}
	if err := svc.OpenInVSCode("web", "/srv\x1b]0;x\a"); err != nil || gotDir != "" {
		t.Fatalf("control bytes: err %v, dir %q, want the default folder", err, gotDir)
	}
	if err := svc.OpenInVSCode("nope", ""); err == nil || calls != 2 {
		t.Fatalf("unknown host: err %v after %d launches, want an error and no launch", err, calls)
	}
}

func TestFolderJump(t *testing.T) {
	svc, st := newTestHostService(t)
	for _, h := range []Host{
		{Alias: "bastion", HostName: "bastion.example", Group: "prod"},
		{Alias: "db", HostName: "db.example", Group: "prod"},
	} {
		if err := svc.Save(h, ""); err != nil {
			t.Fatalf("add %s: %v", h.Alias, err)
		}
	}
	if err := svc.SetFolderJump("prod", "bastion"); err != nil {
		t.Fatalf("SetFolderJump: %v", err)
	}
	if got := svc.FolderJumps(); len(got) != 1 || got["prod"] != "bastion" {
		t.Fatalf("FolderJumps = %v", got)
	}

	byAlias := func() map[string]Host {
		hosts, err := svc.List()
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]Host{}
		for _, h := range hosts {
			out[h.Alias] = h
		}
		return out
	}
	hosts := byAlias()
	if got := hosts["db"].FolderProxyJump; got != "bastion" {
		t.Fatalf("db inherits %q", got)
	}
	if got := hosts["bastion"].FolderProxyJump; got != "" {
		t.Fatalf("bastion inherits its own folder's jump host %q", got)
	}

	// Saving the editor's DTO back must not turn the inherited value into the host's own.
	db := hosts["db"]
	db.Description = "edited"
	if err := svc.Save(db, "db"); err != nil {
		t.Fatal(err)
	}
	h, _, _ := st.HostByAlias("db")
	if h.ProxyJump != "" || h.EffectiveProxyJump() != "bastion" {
		t.Fatalf("db after save: own %q effective %q", h.ProxyJump, h.EffectiveProxyJump())
	}

	if err := svc.SetFolderJump("prod", ""); err != nil {
		t.Fatal(err)
	}
	if got := byAlias()["db"].FolderProxyJump; got != "" {
		t.Fatalf("db after clear: %q", got)
	}
}
