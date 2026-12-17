package services

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// KeybindingsService owns keybindings.json in hui's config directory, like VS Code's file of
// the same name: Settings writes it, and a hand edit is picked up while hui runs. The file is
// only carried here; the frontend parses it, since it is the one that knows the actions.
type KeybindingsService struct {
	path string
	emit func(name string, data any)

	// writeMu keeps a write and the poll apart: a poll between a write's rename and its
	// remember() would echo hui's own write back, after a newer one may already be under way.
	writeMu sync.Mutex
	mu      sync.Mutex
	modTime time.Time
	size    int64
}

// KeybindingsFile is the file as it stands; Exists is false before anything was written.
type KeybindingsFile struct {
	Path    string `json:"path"`
	Exists  bool   `json:"exists"`
	Content string `json:"content"`
}

// keybindingsPoll is how often a hand edit is looked for; a stat a second costs nothing.
const keybindingsPoll = time.Second

// NewKeybindingsService resolves the file's path: <config dir>/hui/keybindings.json.
func NewKeybindingsService() (*KeybindingsService, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return nil, fmt.Errorf("keybindings: config dir: %w", err)
	}
	return newKeybindingsService(filepath.Join(dir, "hui", "keybindings.json"), defaultEmit), nil
}

func newKeybindingsService(path string, emit func(string, any)) *KeybindingsService {
	return &KeybindingsService{path: path, emit: emit}
}

// ServiceStartup starts watching the file for edits made outside hui.
func (s *KeybindingsService) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	s.remember()
	go s.watch(ctx)
	return nil
}

// Read returns the file; a missing file is not an error, it means "all defaults".
func (s *KeybindingsService) Read() (KeybindingsFile, error) {
	f := KeybindingsFile{Path: s.path}
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return f, nil
	}
	if err != nil {
		return f, fmt.Errorf("keybindings: read %s: %w", s.path, err)
	}
	f.Exists = true
	f.Content = string(data)
	return f, nil
}

// Write replaces the file atomically, so an editor watching it never sees half of it.
func (s *KeybindingsService) Write(content string) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.path), 0o700); err != nil {
		return fmt.Errorf("keybindings: %w", err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".keybindings-*.json")
	if err != nil {
		return fmt.Errorf("keybindings: %w", err)
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.WriteString(content); err != nil {
		tmp.Close()
		return fmt.Errorf("keybindings: write: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("keybindings: write: %w", err)
	}
	if err := os.Rename(tmp.Name(), s.path); err != nil {
		return fmt.Errorf("keybindings: replace %s: %w", s.path, err)
	}
	// Our own write is not news to the frontend that made it.
	s.remember()
	return nil
}

// Open shows the file in the system's editor for .json, creating it first if needed.
func (s *KeybindingsService) Open(seed string) error {
	if _, err := os.Stat(s.path); errors.Is(err, os.ErrNotExist) {
		if err := s.Write(seed); err != nil {
			return err
		}
	}
	app := application.Get()
	if app == nil {
		return errors.New("keybindings: no application")
	}
	return app.Browser.OpenFile(s.path)
}

// remember records the file's current state as seen.
func (s *KeybindingsService) remember() {
	mod, size := s.stat()
	s.mu.Lock()
	s.modTime, s.size = mod, size
	s.mu.Unlock()
}

func (s *KeybindingsService) stat() (time.Time, int64) {
	fi, err := os.Stat(s.path)
	if err != nil {
		return time.Time{}, -1
	}
	return fi.ModTime(), fi.Size()
}

// changed reports whether the file differs from what was last seen, and records it.
func (s *KeybindingsService) changed() bool {
	mod, size := s.stat()
	s.mu.Lock()
	defer s.mu.Unlock()
	if mod.Equal(s.modTime) && size == s.size {
		return false
	}
	s.modTime, s.size = mod, size
	return true
}

// watch polls for edits: no fsnotify dependency, and editors that replace the file by rename
// (most of them) are seen the same way as ones that write in place.
func (s *KeybindingsService) watch(ctx context.Context) {
	t := time.NewTicker(keybindingsPoll)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.poll()
		}
	}
}

// poll emits the file when it changed outside hui since the last look.
func (s *KeybindingsService) poll() {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	if !s.changed() {
		return
	}
	f, err := s.Read()
	if err != nil {
		s.forget()
		return
	}
	s.emit(EventKeybindings, f)
}

// forget drops what was last seen, so the next poll looks again: for an edit whose read failed
// (an editor on Windows can hold the file locked while it saves).
func (s *KeybindingsService) forget() {
	s.mu.Lock()
	s.modTime, s.size = time.Time{}, -2
	s.mu.Unlock()
}
