package services

import (
	"context"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// misc helper: a settings service whose emitted events are recorded with their name.
type miscEvent struct {
	name string
	data any
}

type miscRecorder struct {
	mu     sync.Mutex
	events []miscEvent
}

func (r *miscRecorder) emit(name string, data any) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.events = append(r.events, miscEvent{name, data})
}

func (r *miscRecorder) count() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.events)
}

func (r *miscRecorder) last() miscEvent {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.events[len(r.events)-1]
}

func miscSettingsWithRecorder(t *testing.T) (*SettingsService, *miscRecorder) {
	t.Helper()
	dir := t.TempDir()
	rec := &miscRecorder{}
	s := newSettingsService(
		filepath.Join(dir, "hui", "settings.json"),
		filepath.Join(dir, "hui", "images"),
		rec.emit,
	)
	return s, rec
}

// misc helper: a hand edit. The content length differs from the previous one, so the size
// changes even when the file system's mtime granularity would hide the write.
func miscHandEdit(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestMiscSettingsPollEmitsOutsideEdit(t *testing.T) {
	s, rec := miscSettingsWithRecorder(t)
	s.remember()

	miscHandEdit(t, s.path, `{"theme": "light"}`)
	s.poll()

	if rec.count() != 1 {
		t.Fatalf("poll emitted %d events for one hand edit, want 1", rec.count())
	}
	ev := rec.last()
	if ev.name != EventSettings {
		t.Errorf("event name = %q, want %q", ev.name, EventSettings)
	}
	f, ok := ev.data.(SettingsFile)
	if !ok {
		t.Fatalf("event payload is %T, want SettingsFile", ev.data)
	}
	if !f.Exists || f.Content != `{"theme": "light"}` || f.Path != s.path {
		t.Errorf("emitted %+v, want the edited content", f)
	}

	// Nothing changed since: a second poll must stay quiet.
	s.poll()
	if rec.count() != 1 {
		t.Fatalf("second poll with no change emitted again (%d events)", rec.count())
	}
}

func TestMiscSettingsPollIgnoresOwnWrite(t *testing.T) {
	s, rec := miscSettingsWithRecorder(t)
	s.remember()
	if err := s.Write(`{"theme": "dark"}`); err != nil {
		t.Fatal(err)
	}
	s.poll()
	if rec.count() != 0 {
		t.Fatalf("poll echoed hui's own write back (%d events)", rec.count())
	}
}

func TestMiscSettingsPollReportsDeletion(t *testing.T) {
	s, rec := miscSettingsWithRecorder(t)
	if err := s.Write(`{"a": 1}`); err != nil {
		t.Fatal(err)
	}
	s.remember()

	if err := os.Remove(s.path); err != nil {
		t.Fatal(err)
	}
	s.poll()
	if rec.count() != 1 {
		t.Fatalf("poll emitted %d events for a deleted file, want 1", rec.count())
	}
	f := rec.last().data.(SettingsFile)
	if f.Exists || f.Content != "" {
		t.Errorf("deleted file emitted as %+v, want Exists=false", f)
	}
}

func TestMiscSettingsStartupWatchesForEdits(t *testing.T) {
	s, rec := miscSettingsWithRecorder(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if err := s.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		t.Fatalf("ServiceStartup: %v", err)
	}
	miscHandEdit(t, s.path, `{"font": "mono"}`)

	waitFor(t, "the watcher to report the hand edit", func() bool {
		return rec.count() >= 1
	})
	if got := rec.last().data.(SettingsFile).Content; got != `{"font": "mono"}` {
		t.Errorf("watcher emitted content %q", got)
	}
}

func TestMiscSettingsWatchStopsOnCancel(t *testing.T) {
	s, _ := miscSettingsWithRecorder(t)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		s.watch(ctx)
		close(done)
	}()
	cancel()
	waitFor(t, "watch to return after cancel", func() bool {
		select {
		case <-done:
			return true
		default:
			return false
		}
	})
}

func miscKeybindingsWithRecorder(t *testing.T) (*KeybindingsService, *miscRecorder) {
	t.Helper()
	rec := &miscRecorder{}
	path := filepath.Join(t.TempDir(), "hui", "keybindings.json")
	return newKeybindingsService(path, rec.emit), rec
}

func TestMiscKeybindingsStartupWatchesForEdits(t *testing.T) {
	s, rec := miscKeybindingsWithRecorder(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if err := s.ServiceStartup(ctx, application.ServiceOptions{}); err != nil {
		t.Fatalf("ServiceStartup: %v", err)
	}
	miscHandEdit(t, s.path, `{"leader": "ctrl+b"}`)

	waitFor(t, "the watcher to report the hand edit", func() bool {
		return rec.count() >= 1
	})
	ev := rec.last()
	if ev.name != EventKeybindings {
		t.Errorf("event name = %q, want %q", ev.name, EventKeybindings)
	}
	f, ok := ev.data.(KeybindingsFile)
	if !ok {
		t.Fatalf("event payload is %T, want KeybindingsFile", ev.data)
	}
	if !f.Exists || f.Content != `{"leader": "ctrl+b"}` {
		t.Errorf("emitted %+v, want the edited content", f)
	}
}

func TestMiscKeybindingsWatchIgnoresOwnWrite(t *testing.T) {
	s, rec := miscKeybindingsWithRecorder(t)
	s.remember()
	if err := s.Write(`{"leader": ""}`); err != nil {
		t.Fatal(err)
	}
	// Run the watcher's own check once, as its ticker would.
	if s.changed() {
		t.Fatal("hui's own keybindings write was seen as an outside edit")
	}
	if rec.count() != 0 {
		t.Fatalf("unexpected events: %d", rec.count())
	}
}

func TestMiscKeybindingsWatchStopsOnCancel(t *testing.T) {
	s, _ := miscKeybindingsWithRecorder(t)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		s.watch(ctx)
		close(done)
	}()
	cancel()
	waitFor(t, "watch to return after cancel", func() bool {
		select {
		case <-done:
			return true
		default:
			return false
		}
	})
}

func TestMiscNewSettingsServiceResolvesPaths(t *testing.T) {
	s, err := NewSettingsService()
	if err != nil {
		t.Fatalf("NewSettingsService: %v", err)
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		t.Skipf("no user config dir here: %v", err)
	}
	if want := filepath.Join(dir, "hui", "settings.json"); s.path != want {
		t.Errorf("path = %q, want %q", s.path, want)
	}
	if want := filepath.Join(dir, "hui", "images"); s.imagesDir != want {
		t.Errorf("imagesDir = %q, want %q", s.imagesDir, want)
	}
}

func TestMiscNewKeybindingsServiceResolvesPath(t *testing.T) {
	s, err := NewKeybindingsService()
	if err != nil {
		t.Fatalf("NewKeybindingsService: %v", err)
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		t.Skipf("no user config dir here: %v", err)
	}
	if want := filepath.Join(dir, "hui", "keybindings.json"); s.path != want {
		t.Errorf("path = %q, want %q", s.path, want)
	}
}

// A read that fails (an editor on Windows can hold the file locked while it saves) must not
// mark the edit as seen: the next poll has to try again and deliver it.
func TestMiscPollRetriesAfterFailedRead(t *testing.T) {
	dir := t.TempDir()
	// A directory where the file should be: stat works, reading fails.
	settingsPath := filepath.Join(dir, "settings.json")
	keysPath := filepath.Join(dir, "keybindings.json")
	for _, p := range []string{settingsPath, keysPath} {
		if err := os.Mkdir(p, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	var emitted []string
	emit := func(name string, _ any) { emitted = append(emitted, name) }
	ss := newSettingsService(settingsPath, filepath.Join(dir, "images"), emit)
	ks := newKeybindingsService(keysPath, emit)

	ss.poll()
	ks.poll()
	if len(emitted) != 0 {
		t.Fatalf("emitted %v for unreadable files", emitted)
	}
	if !ss.changed() {
		t.Error("settings: a failed read was remembered as seen; the next poll would skip the edit")
	}
	if !ks.changed() {
		t.Error("keybindings: a failed read was remembered as seen; the next poll would skip the edit")
	}
}
