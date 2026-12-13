package services

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func newTestKeybindings(t *testing.T) (*KeybindingsService, *[]KeybindingsFile) {
	t.Helper()
	var mu sync.Mutex
	var got []KeybindingsFile
	path := filepath.Join(t.TempDir(), "hui", "keybindings.json")
	s := newKeybindingsService(path, func(_ string, data any) {
		mu.Lock()
		got = append(got, data.(KeybindingsFile))
		mu.Unlock()
	})
	return s, &got
}

func TestKeybindingsMissingFileIsDefaults(t *testing.T) {
	s, _ := newTestKeybindings(t)
	f, err := s.Read()
	if err != nil {
		t.Fatalf("Read: %v", err)
	}
	if f.Exists || f.Content != "" || f.Path == "" {
		t.Fatalf("Read = %+v, want a path and no file", f)
	}
}

func TestKeybindingsWriteThenRead(t *testing.T) {
	s, _ := newTestKeybindings(t)
	if err := s.Write(`{"leader": "ctrl+b"}`); err != nil {
		t.Fatalf("Write: %v", err)
	}
	f, err := s.Read()
	if err != nil || !f.Exists || f.Content != `{"leader": "ctrl+b"}` {
		t.Fatalf("Read = %+v, %v", f, err)
	}
	// No temp file left behind next to it.
	entries, _ := os.ReadDir(filepath.Dir(f.Path))
	if len(entries) != 1 {
		t.Fatalf("dir holds %d entries, want the file alone", len(entries))
	}
}

// Our own write is not reported back; a hand edit is.
func TestKeybindingsChangedSeesOnlyOutsideEdits(t *testing.T) {
	s, _ := newTestKeybindings(t)
	s.remember()
	if err := s.Write(`{}`); err != nil {
		t.Fatal(err)
	}
	if s.changed() {
		t.Fatal("hui's own write was reported as a change")
	}
	if err := os.WriteFile(s.path, []byte(`{"leader": ""}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if !s.changed() {
		t.Fatal("a hand edit went unnoticed")
	}
	if s.changed() {
		t.Fatal("the same edit was reported twice")
	}
}
