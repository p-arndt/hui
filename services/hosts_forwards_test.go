package services

import (
	"strings"
	"testing"
)

func TestForwardsCRUD(t *testing.T) {
	svc, st := newTestHostService(t)
	if _, err := st.Add(storeHost("web")); err != nil {
		t.Fatalf("add host: %v", err)
	}

	list, err := svc.ListForwards("web")
	if err != nil {
		t.Fatalf("ListForwards: %v", err)
	}
	if list == nil || len(list) != 0 {
		t.Fatalf("empty ListForwards = %#v, want non-nil empty slice", list)
	}

	added, err := svc.AddForward("web", Forward{Kind: "local", BindPort: 5433, TargetPort: 5432})
	if err != nil {
		t.Fatalf("AddForward: %v", err)
	}
	if added.ID == 0 {
		t.Fatal("AddForward returned no id")
	}
	if added.BindHost != "127.0.0.1" || added.TargetHost != "localhost" {
		t.Fatalf("defaults not applied: bind %q target %q", added.BindHost, added.TargetHost)
	}

	remote, err := svc.AddForward("web", Forward{Kind: "remote", BindPort: 8080, TargetHost: "intranet", TargetPort: 80})
	if err != nil {
		t.Fatalf("AddForward remote: %v", err)
	}
	if remote.BindHost != "127.0.0.1" || remote.TargetHost != "intranet" {
		t.Fatalf("remote defaults wrong: %+v", remote)
	}

	list, err = svc.ListForwards("web")
	if err != nil {
		t.Fatalf("ListForwards: %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("ListForwards returned %d, want 2", len(list))
	}

	added.TargetPort = 5555
	if err := svc.UpdateForward("web", added); err != nil {
		t.Fatalf("UpdateForward: %v", err)
	}
	list, _ = svc.ListForwards("web")
	var updated Forward
	for _, f := range list {
		if f.ID == added.ID {
			updated = f
		}
	}
	if updated.TargetPort != 5555 {
		t.Fatalf("update not persisted: %+v", updated)
	}

	if err := svc.DeleteForward("web", added.ID); err != nil {
		t.Fatalf("DeleteForward: %v", err)
	}
	list, _ = svc.ListForwards("web")
	if len(list) != 1 || list[0].ID != remote.ID {
		t.Fatalf("after delete: %+v", list)
	}
	if err := svc.DeleteForward("web", added.ID); err == nil {
		t.Fatal("deleting a removed forward should fail")
	}
}

func TestForwardsValidation(t *testing.T) {
	svc, st := newTestHostService(t)
	if _, err := st.Add(storeHost("web")); err != nil {
		t.Fatalf("add host: %v", err)
	}

	cases := map[string]Forward{
		"bad kind":        {Kind: "dynamic", BindPort: 1080, TargetPort: 80},
		"empty kind":      {BindPort: 1080, TargetPort: 80},
		"bind port zero":  {Kind: "local", BindPort: 0, TargetPort: 80},
		"bind port high":  {Kind: "local", BindPort: 70000, TargetPort: 80},
		"target port 0":   {Kind: "local", BindPort: 1080, TargetPort: 0},
		"target port big": {Kind: "remote", BindPort: 1080, TargetPort: 99999},
	}
	for name, f := range cases {
		if _, err := svc.AddForward("web", f); err == nil {
			t.Errorf("%s: AddForward accepted %+v", name, f)
		}
	}

	if _, err := svc.AddForward("web", Forward{Kind: "local", BindPort: 9000, TargetPort: 80}); err != nil {
		t.Fatalf("first forward: %v", err)
	}
	// Same kind and listener is a duplicate.
	if _, err := svc.AddForward("web", Forward{Kind: "local", BindPort: 9000, TargetPort: 81}); err == nil {
		t.Fatal("duplicate listener accepted")
	}
}

func TestForwardsUnknownAlias(t *testing.T) {
	svc, _ := newTestHostService(t)

	if _, err := svc.ListForwards("nope"); err == nil || !strings.Contains(err.Error(), "unknown host") {
		t.Fatalf("ListForwards unknown alias: %v", err)
	}
	if _, err := svc.AddForward("nope", Forward{Kind: "local", BindPort: 1, TargetPort: 2}); err == nil {
		t.Fatal("AddForward on unknown alias succeeded")
	}
	if err := svc.UpdateForward("nope", Forward{ID: 1, Kind: "local", BindPort: 1, TargetPort: 2}); err == nil {
		t.Fatal("UpdateForward on unknown alias succeeded")
	}
	if err := svc.DeleteForward("nope", 1); err == nil {
		t.Fatal("DeleteForward on unknown alias succeeded")
	}
}
