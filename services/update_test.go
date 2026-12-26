package services

import (
	"context"
	"errors"
	"testing"

	"hui/internal/buildinfo"
)

// misc helper: a released build's version for the length of one test. The updater is left
// nil, so a test must not reach a path that would call it (no network in unit tests).
func miscReleasedVersion(t *testing.T, v string) {
	t.Helper()
	old := buildinfo.Version
	buildinfo.Version = v
	t.Cleanup(func() { buildinfo.Version = old })
}

func TestMiscUpdateVersionIsBuildVersion(t *testing.T) {
	miscReleasedVersion(t, "1.2.3")
	s := &UpdateService{}
	if got := s.Version(); got != "1.2.3" {
		t.Fatalf("Version() = %q, want 1.2.3", got)
	}
}

func TestMiscUpdateDevBuildVersion(t *testing.T) {
	miscReleasedVersion(t, "dev")
	if got := (&UpdateService{}).Version(); got != "dev" {
		t.Fatalf("Version() = %q, want dev for a source build", got)
	}
}

func TestMiscUpdateStatusReportsCurrent(t *testing.T) {
	miscReleasedVersion(t, "1.2.3")
	st := (&UpdateService{}).status()
	if st.Current != "1.2.3" || st.Installed || st.Latest != "" || st.Available {
		t.Fatalf("status() = %+v, want current 1.2.3 and nothing else", st)
	}
}

func TestMiscUpdateCheckRefusesDevBuild(t *testing.T) {
	miscReleasedVersion(t, "dev")
	st, err := (&UpdateService{}).Check(context.Background())
	if !errors.Is(err, errDevBuild) {
		t.Fatalf("Check on a dev build: err = %v, want errDevBuild", err)
	}
	if st.Current != "dev" || st.Available {
		t.Fatalf("Check status = %+v, want current dev and not available", st)
	}
}

func TestMiscUpdateInstallRefusesDevBuild(t *testing.T) {
	miscReleasedVersion(t, "dev")
	st, err := (&UpdateService{}).Install(context.Background())
	if !errors.Is(err, errDevBuild) {
		t.Fatalf("Install on a dev build: err = %v, want errDevBuild", err)
	}
	if st.Installed {
		t.Fatal("a refused install reported Installed")
	}
}

// Once an install has happened, a second Install is a no-op that reports it, without
// downloading again (the updater is nil here, so reaching it would panic).
func TestMiscUpdateInstallAfterInstalledIsNoop(t *testing.T) {
	miscReleasedVersion(t, "1.2.3")
	s := &UpdateService{installed: true}
	st, err := s.Install(context.Background())
	if err != nil {
		t.Fatalf("Install after an install: %v", err)
	}
	if !st.Installed || st.Current != "1.2.3" {
		t.Fatalf("Install status = %+v, want Installed with current 1.2.3", st)
	}
}

// The installed flag is what Check and Install read back; status() must carry it.
func TestMiscUpdateStatusCarriesInstalled(t *testing.T) {
	miscReleasedVersion(t, "1.2.3")
	s := &UpdateService{installed: true}
	if st := s.status(); !st.Installed {
		t.Fatalf("status() after install = %+v, want Installed", st)
	}
}

func TestAppBundle(t *testing.T) {
	for exe, want := range map[string]string{
		"/Applications/hui.app/Contents/MacOS/hui": "/Applications/hui.app",
		"/usr/local/bin/hui":                       "",
		"C:\\Programs\\hui\\hui.exe":               "",
	} {
		if got := appBundle(exe); got != want {
			t.Errorf("appBundle(%q) = %q, want %q", exe, got, want)
		}
	}
}
