package services

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// SettingsService owns settings.json in hui's config directory, next to keybindings.json. The
// frontend parses and writes the file; a hand edit is picked up while hui runs. It also keeps the
// images a setting can refer to (a background, say) in <config dir>/hui/images, so the file
// itself only ever carries a file name.
type SettingsService struct {
	path      string
	imagesDir string
	emit      func(name string, data any)

	// writeMu keeps a write and the poll apart: a poll between a write's rename and its
	// remember() would echo hui's own write back, after a newer one may already be under way.
	writeMu sync.Mutex
	mu      sync.Mutex
	modTime time.Time
	size    int64
}

// SettingsFile is the file as it stands; Exists is false before anything was written.
type SettingsFile struct {
	Path    string `json:"path"`
	Exists  bool   `json:"exists"`
	Content string `json:"content"`
}

// settingsPoll is how often a hand edit is looked for; a stat a second costs nothing.
const settingsPoll = time.Second

// maxImageBytes caps one decoded image; a background or avatar has no business being bigger.
const maxImageBytes = 25 << 20

// imageName is what SaveImage hands out and LoadImage/DeleteImage accept: a bare file name.
// Nothing with a separator or "..", and only the three extensions SaveImage writes.
var imageName = regexp.MustCompile(`^[a-z0-9]+\.(png|jpg|webp)$`)

// imageExt maps a data URL's mime subtype to the extension it is stored under.
var imageExt = map[string]string{"png": "png", "jpeg": "jpg", "webp": "webp"}

// extMime maps a stored extension back to its mime type for LoadImage.
var extMime = map[string]string{"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}

// NewSettingsService resolves the paths: <config dir>/hui/settings.json and <config dir>/hui/images.
func NewSettingsService() (*SettingsService, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return nil, fmt.Errorf("settings: config dir: %w", err)
	}
	return newSettingsService(
		filepath.Join(dir, "hui", "settings.json"),
		filepath.Join(dir, "hui", "images"),
		defaultEmit,
	), nil
}

func newSettingsService(path, imagesDir string, emit func(string, any)) *SettingsService {
	return &SettingsService{path: path, imagesDir: imagesDir, emit: emit}
}

// ServiceStartup starts watching the file for edits made outside hui.
func (s *SettingsService) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	s.remember()
	go s.watch(ctx)
	return nil
}

// Read returns the file; a missing file is not an error, it means "all defaults".
func (s *SettingsService) Read() (SettingsFile, error) {
	f := SettingsFile{Path: s.path}
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return f, nil
	}
	if err != nil {
		return f, fmt.Errorf("settings: read %s: %w", s.path, err)
	}
	f.Exists = true
	f.Content = string(data)
	return f, nil
}

// Write replaces the file atomically, so an editor watching it never sees half of it.
func (s *SettingsService) Write(content string) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.path), 0o700); err != nil {
		return fmt.Errorf("settings: %w", err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".settings-*.json")
	if err != nil {
		return fmt.Errorf("settings: %w", err)
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.WriteString(content); err != nil {
		tmp.Close()
		return fmt.Errorf("settings: write: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("settings: write: %w", err)
	}
	if err := os.Rename(tmp.Name(), s.path); err != nil {
		return fmt.Errorf("settings: replace %s: %w", s.path, err)
	}
	// Our own write is not news to the frontend that made it.
	s.remember()
	return nil
}

// Open shows the file in the system's editor for .json, creating it first if needed.
func (s *SettingsService) Open(seed string) error {
	if _, err := os.Stat(s.path); errors.Is(err, os.ErrNotExist) {
		if err := s.Write(seed); err != nil {
			return err
		}
	}
	app := application.Get()
	if app == nil {
		return errors.New("settings: no application")
	}
	return app.Browser.OpenFile(s.path)
}

// SaveImage decodes a data URL (data:image/png|jpeg|webp;base64,...), stores it under a random
// name in the images dir and returns only that name.
func (s *SettingsService) SaveImage(dataURL string) (string, error) {
	const prefix = "data:image/"
	const marker = ";base64,"
	if !strings.HasPrefix(dataURL, prefix) {
		return "", errors.New("settings: image: not an image data URL")
	}
	rest := dataURL[len(prefix):]
	i := strings.Index(rest, marker)
	if i < 0 {
		return "", errors.New("settings: image: not a base64 data URL")
	}
	ext, ok := imageExt[rest[:i]]
	if !ok {
		return "", fmt.Errorf("settings: image: unsupported type %q", rest[:i])
	}
	payload := rest[i+len(marker):]
	// Reject before decoding: the decoded size is about three quarters of the encoded one.
	if base64.StdEncoding.DecodedLen(len(payload)) > maxImageBytes {
		return "", fmt.Errorf("settings: image: larger than %d bytes", maxImageBytes)
	}
	data, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return "", fmt.Errorf("settings: image: %w", err)
	}
	if len(data) > maxImageBytes {
		return "", fmt.Errorf("settings: image: larger than %d bytes", maxImageBytes)
	}

	if err := os.MkdirAll(s.imagesDir, 0o700); err != nil {
		return "", fmt.Errorf("settings: images: %w", err)
	}
	raw := make([]byte, 8)
	if _, err := rand.Read(raw); err != nil {
		return "", fmt.Errorf("settings: image name: %w", err)
	}
	name := hex.EncodeToString(raw) + "." + ext
	// O_EXCL: a name is never handed out twice, not even by an astronomically unlikely clash.
	f, err := os.OpenFile(filepath.Join(s.imagesDir, name), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return "", fmt.Errorf("settings: image: %w", err)
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		os.Remove(f.Name())
		return "", fmt.Errorf("settings: image: write: %w", err)
	}
	if err := f.Close(); err != nil {
		os.Remove(f.Name())
		return "", fmt.Errorf("settings: image: write: %w", err)
	}
	return name, nil
}

// LoadImage returns a stored image as a data URL with its mime type.
func (s *SettingsService) LoadImage(name string) (string, error) {
	mime, err := imageMime(name)
	if err != nil {
		return "", err
	}
	data, err := os.ReadFile(filepath.Join(s.imagesDir, name))
	if err != nil {
		return "", fmt.Errorf("settings: image %s: %w", name, err)
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

// DeleteImage removes a stored image; one that is already gone is not an error.
func (s *SettingsService) DeleteImage(name string) error {
	if _, err := imageMime(name); err != nil {
		return err
	}
	err := os.Remove(filepath.Join(s.imagesDir, name))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("settings: image %s: %w", name, err)
	}
	return nil
}

// imageMime validates a stored image name and returns its mime type.
func imageMime(name string) (string, error) {
	if !imageName.MatchString(name) {
		return "", fmt.Errorf("settings: invalid image name %q", name)
	}
	ext := name[strings.LastIndexByte(name, '.')+1:]
	return extMime[ext], nil
}

// remember records the file's current state as seen.
func (s *SettingsService) remember() {
	mod, size := s.stat()
	s.mu.Lock()
	s.modTime, s.size = mod, size
	s.mu.Unlock()
}

func (s *SettingsService) stat() (time.Time, int64) {
	fi, err := os.Stat(s.path)
	if err != nil {
		return time.Time{}, -1
	}
	return fi.ModTime(), fi.Size()
}

// changed reports whether the file differs from what was last seen, and records it.
func (s *SettingsService) changed() bool {
	mod, size := s.stat()
	s.mu.Lock()
	defer s.mu.Unlock()
	if mod.Equal(s.modTime) && size == s.size {
		return false
	}
	s.modTime, s.size = mod, size
	return true
}

// poll emits the file when it changed outside hui since the last look.
func (s *SettingsService) poll() {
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
	s.emit(EventSettings, f)
}

// forget drops what was last seen, so the next poll looks again: for an edit whose read failed
// (an editor on Windows can hold the file locked while it saves).
func (s *SettingsService) forget() {
	s.mu.Lock()
	s.modTime, s.size = time.Time{}, -2
	s.mu.Unlock()
}

// watch polls for edits: no fsnotify dependency, and editors that replace the file by rename
// (most of them) are seen the same way as ones that write in place.
func (s *SettingsService) watch(ctx context.Context) {
	t := time.NewTicker(settingsPoll)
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
