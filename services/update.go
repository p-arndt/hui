package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/p-arndt/selfupdate"
	"github.com/p-arndt/selfupdate/version"
	"github.com/wailsapp/wails/v3/pkg/application"

	"hui/internal/buildinfo"
	"hui/internal/release"
)

// UpdateStatus is what a check found.
type UpdateStatus struct {
	// Current is the running version ("dev" for a source build).
	Current string `json:"current"`
	// Latest is the newest published release, "" when unknown.
	Latest string `json:"latest"`
	// Available is true when Latest is newer than Current and can be installed.
	Available bool `json:"available"`
	// Installed is true once Install replaced the binary; a restart runs it.
	Installed bool `json:"installed"`
}

// UpdateService checks GitHub Releases for a newer hui, installs it in place of the
// running executable (verified by checksum and signature) and restarts into it.
type UpdateService struct {
	up *selfupdate.Updater

	mu        sync.Mutex
	installed bool
	// successor is the stdin of the instance Restart started. It closes when this process ends,
	// which is what the new one waits for; held here so it is not collected and closed early.
	successor io.Closer
}

// NewUpdateService builds the updater. An invalid configuration is a programming
// error in internal/release, so it fails at startup rather than on first use.
func NewUpdateService() (*UpdateService, error) {
	up, err := selfupdate.New(release.Config())
	if err != nil {
		return nil, err
	}
	// A Windows update renames the running .exe aside; remove what the last one left.
	selfupdate.CleanupLeftovers()
	return &UpdateService{up: up}, nil
}

// errDevBuild is returned for source builds, which have no release to update from.
var errDevBuild = errors.New("this is a development build; updates only apply to released versions")

const (
	checkTimeout   = 20 * time.Second
	installTimeout = 5 * time.Minute
)

// Version returns the running version, "dev" for a source build.
func (s *UpdateService) Version() string { return buildinfo.Version }

// Check looks up the latest release without downloading anything.
func (s *UpdateService) Check(ctx context.Context) (UpdateStatus, error) {
	st := s.status()
	if version.IsDev(st.Current) {
		return st, errDevBuild
	}
	ctx, cancel := context.WithTimeout(ctx, checkTimeout)
	defer cancel()
	res, err := s.up.SelfUpdate(ctx, st.Current, true)
	if err != nil {
		return st, err
	}
	st.Latest = res.Latest
	st.Available = !st.Installed && res.Latest != "" && version.IsNewer(res.Latest, st.Current)
	return st, nil
}

// Install downloads, verifies and installs the latest release. The running process
// keeps its code; Restart starts the new binary.
func (s *UpdateService) Install(ctx context.Context) (UpdateStatus, error) {
	st := s.status()
	if version.IsDev(st.Current) {
		return st, errDevBuild
	}
	if st.Installed {
		return st, nil
	}
	ctx, cancel := context.WithTimeout(ctx, installTimeout)
	defer cancel()
	res, err := s.up.SelfUpdate(ctx, st.Current, false)
	if err != nil {
		return st, err
	}
	st.Latest = res.Latest
	if res.Updated {
		s.mu.Lock()
		s.installed = true
		s.mu.Unlock()
		st.Installed = true
	}
	return st, nil
}

// Restart starts the (updated) executable and quits this instance.
func (s *UpdateService) Restart() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	// macOS counts a child process as part of the app that started it. When that app quits, loginwindow
	// kills what is left of it, WebKit's processes of the new instance included, so the page would load
	// a second time. Started by the system, the new instance is an app of its own.
	if bundle := appBundle(exe); bundle != "" {
		arg := fmt.Sprintf("%s=%d", flagAfterRestart, os.Getpid())
		if out, err := exec.Command("/usr/bin/open", "-n", bundle, "--args", arg).CombinedOutput(); err != nil {
			return fmt.Errorf("could not start %s: %w %s", bundle, err, strings.TrimSpace(string(out)))
		}
		application.Get().Quit()
		return nil
	}
	cmd := exec.Command(exe, flagAfterRestart)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	s.mu.Lock()
	s.successor = stdin
	s.mu.Unlock()
	application.Get().Quit()
	return nil
}

// appBundle returns the macOS app bundle exe runs from, "" when it is a plain binary.
func appBundle(exe string) string {
	if real, err := filepath.EvalSymlinks(exe); err == nil {
		exe = real
	}
	if i := strings.LastIndex(exe, ".app/Contents/MacOS/"); i >= 0 {
		return exe[:i+len(".app")]
	}
	return ""
}

func (s *UpdateService) status() UpdateStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	return UpdateStatus{Current: buildinfo.Version, Installed: s.installed}
}
