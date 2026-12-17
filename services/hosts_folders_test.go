package services

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

// misc helper: the aliases of the hosts in a folder, read from the service's list.
func miscHostsIn(t *testing.T, svc *HostService, group string) []string {
	t.Helper()
	hosts, err := svc.List()
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	var out []string
	for _, h := range hosts {
		if h.Group == group {
			out = append(out, h.Alias)
		}
	}
	return out
}

// misc helper: a folder with the given hosts in it.
func miscFolderWithHosts(t *testing.T, svc *HostService, folder string, aliases ...string) {
	t.Helper()
	if err := svc.AddFolder(folder); err != nil {
		t.Fatalf("AddFolder(%q): %v", folder, err)
	}
	for _, a := range aliases {
		if err := svc.Save(Host{Alias: a, HostName: a + ".example.com", Group: folder}, ""); err != nil {
			t.Fatalf("Save(%q): %v", a, err)
		}
	}
}

func TestMiscRenameFolderMovesHosts(t *testing.T) {
	svc, _ := newTestHostService(t)
	miscFolderWithHosts(t, svc, "prod", "web", "db")

	if err := svc.RenameFolder("prod", "live"); err != nil {
		t.Fatalf("RenameFolder: %v", err)
	}
	if got := svc.Folders(); !reflect.DeepEqual(got, []string{"live"}) {
		t.Fatalf("Folders = %v, want [live]", got)
	}
	if got := miscHostsIn(t, svc, "live"); len(got) != 2 {
		t.Fatalf("hosts in live = %v, want both hosts moved", got)
	}
	if got := miscHostsIn(t, svc, "prod"); len(got) != 0 {
		t.Fatalf("hosts still in prod after rename: %v", got)
	}
}

func TestMiscRenameFolderKeepsItsJumpHost(t *testing.T) {
	svc, _ := newTestHostService(t)
	miscFolderWithHosts(t, svc, "prod", "web")
	if err := svc.SetFolderJump("prod", "bastion"); err != nil {
		t.Fatalf("SetFolderJump: %v", err)
	}

	if err := svc.RenameFolder("prod", "live"); err != nil {
		t.Fatalf("RenameFolder: %v", err)
	}
	jumps := svc.FolderJumps()
	if jumps["live"] != "bastion" || jumps["prod"] != "" {
		t.Fatalf("FolderJumps = %v, want the jump host under the new name", jumps)
	}
}

func TestMiscRenameFolderErrors(t *testing.T) {
	svc, _ := newTestHostService(t)
	miscFolderWithHosts(t, svc, "prod", "web")
	miscFolderWithHosts(t, svc, "dev", "api")

	if err := svc.RenameFolder("missing", "x"); err == nil {
		t.Error("renaming an unknown folder should fail")
	}
	if err := svc.RenameFolder("prod", "dev"); err == nil {
		t.Error("renaming onto an existing folder should fail")
	}
	// A failed rename must leave both folders and their hosts as they were.
	if got := svc.Folders(); !reflect.DeepEqual(got, []string{"prod", "dev"}) {
		t.Fatalf("Folders after failed renames = %v, want [prod dev]", got)
	}
	if got := miscHostsIn(t, svc, "prod"); !reflect.DeepEqual(got, []string{"web"}) {
		t.Fatalf("hosts in prod after failed rename = %v, want [web]", got)
	}
}

func TestMiscRenameFolderToSameNameIsNoop(t *testing.T) {
	svc, _ := newTestHostService(t)
	miscFolderWithHosts(t, svc, "prod", "web")
	if err := svc.RenameFolder("prod", "prod"); err != nil {
		t.Fatalf("RenameFolder to own name: %v", err)
	}
	if got := miscHostsIn(t, svc, "prod"); !reflect.DeepEqual(got, []string{"web"}) {
		t.Fatalf("hosts in prod = %v, want [web]", got)
	}
}

func TestMiscDeleteFolderKeepsHosts(t *testing.T) {
	svc, _ := newTestHostService(t)
	miscFolderWithHosts(t, svc, "prod", "web", "db")
	if err := svc.Save(Host{Alias: "loose", HostName: "loose.example.com"}, ""); err != nil {
		t.Fatalf("Save: %v", err)
	}

	if err := svc.DeleteFolder("prod"); err != nil {
		t.Fatalf("DeleteFolder: %v", err)
	}
	if got := svc.Folders(); len(got) != 0 {
		t.Fatalf("Folders = %v, want none", got)
	}
	hosts, err := svc.List()
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(hosts) != 3 {
		t.Fatalf("DeleteFolder removed hosts: %d left, want 3", len(hosts))
	}
	for _, h := range hosts {
		if h.Group != "" {
			t.Errorf("host %q kept group %q after its folder was deleted", h.Alias, h.Group)
		}
	}
}

func TestMiscDeleteEmptyFolder(t *testing.T) {
	svc, _ := newTestHostService(t)
	if err := svc.AddFolder("empty"); err != nil {
		t.Fatalf("AddFolder: %v", err)
	}
	if err := svc.AddFolder("keep"); err != nil {
		t.Fatalf("AddFolder: %v", err)
	}
	if err := svc.DeleteFolder("empty"); err != nil {
		t.Fatalf("DeleteFolder of an empty folder: %v", err)
	}
	if got := svc.Folders(); !reflect.DeepEqual(got, []string{"keep"}) {
		t.Fatalf("Folders = %v, want [keep]", got)
	}
}

func TestMiscDeleteFolderDropsItsJumpHost(t *testing.T) {
	svc, _ := newTestHostService(t)
	miscFolderWithHosts(t, svc, "prod", "web")
	if err := svc.SetFolderJump("prod", "bastion"); err != nil {
		t.Fatalf("SetFolderJump: %v", err)
	}
	if err := svc.DeleteFolder("prod"); err != nil {
		t.Fatalf("DeleteFolder: %v", err)
	}
	if jumps := svc.FolderJumps(); len(jumps) != 0 {
		t.Fatalf("FolderJumps = %v after the folder was deleted, want none", jumps)
	}
}

func TestMiscDeleteUnknownFolderErrors(t *testing.T) {
	svc, _ := newTestHostService(t)
	miscFolderWithHosts(t, svc, "prod", "web")
	if err := svc.DeleteFolder("nope"); err == nil {
		t.Fatal("deleting an unknown folder should fail")
	}
	if got := miscHostsIn(t, svc, "prod"); !reflect.DeepEqual(got, []string{"web"}) {
		t.Fatalf("hosts in prod = %v, want [web] untouched", got)
	}
}

// misc helper: writes an ssh config under a fake home and points HOME/USERPROFILE at it.
func miscFakeHome(t *testing.T, config string) string {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	if config == "" {
		return home
	}
	if err := os.MkdirAll(filepath.Join(home, ".ssh"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(home, ".ssh", "config"), []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	return home
}

const miscSSHConfig = `Host web
    HostName web.example.com
    User deploy
    Port 2222

Host db
    HostName 10.0.0.5

Host *
    ServerAliveInterval 30
`

func TestMiscImportSSHConfigAddsConcreteHosts(t *testing.T) {
	miscFakeHome(t, miscSSHConfig)
	svc, _ := newTestHostService(t)

	n, err := svc.ImportSSHConfig()
	if err != nil {
		t.Fatalf("ImportSSHConfig: %v", err)
	}
	if n != 2 {
		t.Fatalf("ImportSSHConfig returned %d, want 2 (the wildcard is not a host)", n)
	}
	hosts, err := svc.List()
	if err != nil {
		t.Fatal(err)
	}
	byAlias := map[string]Host{}
	for _, h := range hosts {
		byAlias[h.Alias] = h
	}
	if len(byAlias) != 2 {
		t.Fatalf("imported aliases = %v, want web and db only", byAlias)
	}
	web := byAlias["web"]
	if web.HostName != "web.example.com" || web.User != "deploy" || web.Port != 2222 {
		t.Errorf("web imported as %+v", web)
	}
	if byAlias["db"].HostName != "10.0.0.5" {
		t.Errorf("db imported as %+v", byAlias["db"])
	}
}

func TestMiscImportSSHConfigTwiceDoesNotDuplicate(t *testing.T) {
	miscFakeHome(t, miscSSHConfig)
	svc, _ := newTestHostService(t)

	if _, err := svc.ImportSSHConfig(); err != nil {
		t.Fatalf("first import: %v", err)
	}
	n, err := svc.ImportSSHConfig()
	if err != nil {
		t.Fatalf("second import: %v", err)
	}
	if n != 2 {
		t.Errorf("second import returned %d, want 2", n)
	}
	hosts, err := svc.List()
	if err != nil {
		t.Fatal(err)
	}
	if len(hosts) != 2 {
		t.Fatalf("after two imports there are %d hosts, want 2", len(hosts))
	}
}

func TestMiscImportSSHConfigMissingFileErrors(t *testing.T) {
	miscFakeHome(t, "")
	svc, _ := newTestHostService(t)
	if _, err := svc.ImportSSHConfig(); err == nil {
		t.Fatal("import without an ~/.ssh/config should fail")
	}
	if hosts, _ := svc.List(); len(hosts) != 0 {
		t.Fatalf("a failed import added %d hosts", len(hosts))
	}
}
