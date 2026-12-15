package services

import (
	"os"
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
	return newHostService(st, filepath.Join(dir, "descriptions.json")), st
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

// descriptionOf returns the listed description of alias.
func descriptionOf(t *testing.T, svc *HostService, alias string) string {
	t.Helper()
	hosts, err := svc.List()
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	for _, h := range hosts {
		if h.Alias == alias {
			return h.Description
		}
	}
	t.Fatalf("no host %q in %+v", alias, hosts)
	return ""
}

func TestHostsDescription(t *testing.T) {
	svc, _ := newTestHostService(t)
	save := func(h Host, original string) {
		t.Helper()
		if err := svc.Save(h, original); err != nil {
			t.Fatalf("save %q: %v", h.Alias, err)
		}
	}

	save(Host{Alias: "web", HostName: "web.example.com", Description: "  Main web server "}, "")
	if got := descriptionOf(t, svc, "web"); got != "Main web server" {
		t.Fatalf("after add: %q", got)
	}

	save(Host{Alias: "www", HostName: "web.example.com", Description: "Renamed"}, "web")
	if got := descriptionOf(t, svc, "www"); got != "Renamed" {
		t.Fatalf("after rename: %q", got)
	}
	// The old alias must not hand its description to a new host.
	save(Host{Alias: "web", HostName: "other.example.com"}, "")
	if got := descriptionOf(t, svc, "web"); got != "" {
		t.Fatalf("old alias kept its description: %q", got)
	}

	save(Host{Alias: "www", HostName: "web.example.com"}, "www")
	if got := descriptionOf(t, svc, "www"); got != "" {
		t.Fatalf("after clearing: %q", got)
	}

	save(Host{Alias: "www", HostName: "web.example.com", Description: "Back"}, "www")
	if err := svc.Delete("www"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	save(Host{Alias: "www", HostName: "web.example.com"}, "")
	if got := descriptionOf(t, svc, "www"); got != "" {
		t.Fatalf("deleted host left its description: %q", got)
	}
}

func TestHostsBrokenDescriptionsFile(t *testing.T) {
	svc, _ := newTestHostService(t)
	if err := svc.Save(Host{Alias: "web", HostName: "web.example.com"}, ""); err != nil {
		t.Fatalf("add: %v", err)
	}
	if err := os.WriteFile(svc.desc.path, []byte("{broken"), 0o600); err != nil {
		t.Fatal(err)
	}

	if got := descriptionOf(t, svc, "web"); got != "" {
		t.Fatalf("want no description, got %q", got)
	}
	if err := svc.Save(Host{Alias: "web", HostName: "web.example.com", Description: "x"}, "web"); err == nil {
		t.Fatal("saving over a broken file should fail")
	}
	if data, _ := os.ReadFile(svc.desc.path); string(data) != "{broken" {
		t.Fatalf("broken file was overwritten: %q", data)
	}
}
