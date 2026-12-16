package services

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func newTestSettings(t *testing.T) (*SettingsService, *[]SettingsFile) {
	t.Helper()
	var mu sync.Mutex
	var got []SettingsFile
	dir := t.TempDir()
	s := newSettingsService(
		filepath.Join(dir, "hui", "settings.json"),
		filepath.Join(dir, "hui", "images"),
		func(_ string, data any) {
			mu.Lock()
			got = append(got, data.(SettingsFile))
			mu.Unlock()
		},
	)
	return s, &got
}

func TestSettingsMissingFileIsDefaults(t *testing.T) {
	s, _ := newTestSettings(t)
	f, err := s.Read()
	if err != nil {
		t.Fatalf("Read: %v", err)
	}
	if f.Exists || f.Content != "" || f.Path == "" {
		t.Fatalf("Read = %+v, want a path and no file", f)
	}
}

func TestSettingsWriteThenRead(t *testing.T) {
	s, _ := newTestSettings(t)
	if err := s.Write(`{"theme": "dark"}`); err != nil {
		t.Fatalf("Write: %v", err)
	}
	f, err := s.Read()
	if err != nil || !f.Exists || f.Content != `{"theme": "dark"}` {
		t.Fatalf("Read = %+v, %v", f, err)
	}
}

// The atomic write goes through a temp file; none may be left next to the settings file.
func TestSettingsAtomicWriteLeavesNoTempFiles(t *testing.T) {
	s, _ := newTestSettings(t)
	for _, c := range []string{`{}`, `{"a": 1}`} {
		if err := s.Write(c); err != nil {
			t.Fatalf("Write: %v", err)
		}
	}
	entries, _ := os.ReadDir(filepath.Dir(s.path))
	if len(entries) != 1 || entries[0].Name() != "settings.json" {
		t.Fatalf("dir holds %d entries, want settings.json alone", len(entries))
	}
}

// Our own write is not reported back; a hand edit is.
func TestSettingsChangedSeesOnlyOutsideEdits(t *testing.T) {
	s, _ := newTestSettings(t)
	s.remember()
	if err := s.Write(`{}`); err != nil {
		t.Fatal(err)
	}
	if s.changed() {
		t.Fatal("hui's own write was reported as a change")
	}
	if err := os.WriteFile(s.path, []byte(`{"theme": "light"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if !s.changed() {
		t.Fatal("a hand edit went unnoticed")
	}
	if s.changed() {
		t.Fatal("the same edit was reported twice")
	}
}

const testPNG = "data:image/png;base64," + "iVBORw0KGgo="

func TestSettingsSaveLoadImageRoundtrip(t *testing.T) {
	s, _ := newTestSettings(t)
	name, err := s.SaveImage(testPNG)
	if err != nil {
		t.Fatalf("SaveImage: %v", err)
	}
	if !imageName.MatchString(name) || !strings.HasSuffix(name, ".png") {
		t.Fatalf("SaveImage returned %q, want a bare <hex>.png name", name)
	}
	got, err := s.LoadImage(name)
	if err != nil {
		t.Fatalf("LoadImage: %v", err)
	}
	if got != testPNG {
		t.Fatalf("LoadImage = %q, want %q", got, testPNG)
	}
}

func TestSettingsSaveImageJPEGIsStoredAsJPG(t *testing.T) {
	s, _ := newTestSettings(t)
	data := base64.StdEncoding.EncodeToString([]byte("jpeg bytes"))
	name, err := s.SaveImage("data:image/jpeg;base64," + data)
	if err != nil {
		t.Fatalf("SaveImage: %v", err)
	}
	if !strings.HasSuffix(name, ".jpg") {
		t.Fatalf("SaveImage returned %q, want a .jpg name", name)
	}
	got, err := s.LoadImage(name)
	if err != nil || !strings.HasPrefix(got, "data:image/jpeg;base64,") {
		t.Fatalf("LoadImage = %q, %v", got, err)
	}
}

func TestSettingsImageNamesAreValidated(t *testing.T) {
	s, _ := newTestSettings(t)
	for _, name := range []string{"../x.png", "a/b.png", `a\b.png`, "x.exe", "..", "", "X.png"} {
		if _, err := s.LoadImage(name); err == nil {
			t.Errorf("LoadImage(%q) accepted a bad name", name)
		}
		if err := s.DeleteImage(name); err == nil {
			t.Errorf("DeleteImage(%q) accepted a bad name", name)
		}
	}
}

func TestSettingsDeleteMissingImageIsNil(t *testing.T) {
	s, _ := newTestSettings(t)
	if err := s.DeleteImage("abc123.png"); err != nil {
		t.Fatalf("DeleteImage of a missing file = %v, want nil", err)
	}
}

func TestSettingsDeleteImageRemoves(t *testing.T) {
	s, _ := newTestSettings(t)
	name, err := s.SaveImage(testPNG)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteImage(name); err != nil {
		t.Fatalf("DeleteImage: %v", err)
	}
	if _, err := s.LoadImage(name); err == nil {
		t.Fatal("LoadImage after DeleteImage still found the image")
	}
}

func TestSettingsSaveImageRejectsNonImage(t *testing.T) {
	s, _ := newTestSettings(t)
	for _, u := range []string{
		"data:text/plain;base64,aGk=",
		"data:image/svg+xml;base64,PHN2Zy8+",
		"https://example.com/a.png",
		"data:image/png,not-base64",
	} {
		if _, err := s.SaveImage(u); err == nil {
			t.Errorf("SaveImage(%q) accepted a non-image data URL", u)
		}
	}
}
