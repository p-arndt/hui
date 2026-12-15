package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

// descriptions keeps the host descriptions in hui's config directory, keyed by alias. hop's
// store has no such field and drops what it does not know, so they cannot live in its files.
// Nothing is cached: the file is read on every use, so a hand edit or a second hui is seen.
type descriptions struct {
	path string
	mu   sync.Mutex
}

// defaultDescriptionsPath is <config dir>/hui/descriptions.json.
func defaultDescriptionsPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("descriptions: config dir: %w", err)
	}
	return filepath.Join(dir, "hui", "descriptions.json"), nil
}

// all returns every description; a missing file means there are none.
func (d *descriptions) all() (map[string]string, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.read()
}

// set stores the description of alias (blank removes it) and drops the one of oldAlias when
// the host was renamed.
func (d *descriptions) set(oldAlias, alias, text string) error {
	d.mu.Lock()
	defer d.mu.Unlock()

	// An unreadable file is an error here, never overwritten: it may be a half-done hand edit.
	m, err := d.read()
	if err != nil {
		return err
	}
	_, hadOld := m[oldAlias]
	renamed := hadOld && oldAlias != alias
	if !renamed && m[alias] == text {
		return nil
	}
	if renamed {
		delete(m, oldAlias)
	}
	if text == "" {
		delete(m, alias)
	} else {
		m[alias] = text
	}
	return d.write(m)
}

func (d *descriptions) read() (map[string]string, error) {
	m := map[string]string{}
	data, err := os.ReadFile(d.path)
	if errors.Is(err, os.ErrNotExist) {
		return m, nil
	}
	if err != nil {
		return nil, fmt.Errorf("descriptions: %w", err)
	}
	if err := json.Unmarshal(data, &m); err != nil {
		return nil, fmt.Errorf("descriptions: parse %s: %w", d.path, err)
	}
	if m == nil { // the file holds a literal null
		m = map[string]string{}
	}
	return m, nil
}

// write replaces the file atomically, so a crash never leaves half of it.
func (d *descriptions) write(m map[string]string) error {
	data, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return fmt.Errorf("descriptions: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(d.path), 0o700); err != nil {
		return fmt.Errorf("descriptions: %w", err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(d.path), ".descriptions-*.json")
	if err != nil {
		return fmt.Errorf("descriptions: %w", err)
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(append(data, '\n')); err != nil {
		tmp.Close()
		return fmt.Errorf("descriptions: write: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("descriptions: write: %w", err)
	}
	if err := os.Rename(tmp.Name(), d.path); err != nil {
		return fmt.Errorf("descriptions: replace %s: %w", d.path, err)
	}
	return nil
}
