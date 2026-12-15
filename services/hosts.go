package services

import (
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/p-arndt/hop/pkg/store"
)

// HostService exposes the fleet (~/.ssh/hop.config, shared with the hop TUI) together with
// the host descriptions, which are hui's own.
type HostService struct {
	st   *store.Store
	desc *descriptions
}

func NewHostService(st *store.Store) (*HostService, error) {
	path, err := defaultDescriptionsPath()
	if err != nil {
		return nil, err
	}
	return newHostService(st, path), nil
}

func newHostService(st *store.Store, descriptionsPath string) *HostService {
	return &HostService{st: st, desc: &descriptions{path: descriptionsPath}}
}

// List returns all hosts, pinned first then frecency order (store order).
func (s *HostService) List() ([]Host, error) {
	hosts, err := s.st.Hosts()
	if err != nil {
		return nil, err
	}
	// A broken descriptions file costs the descriptions, never the host list.
	desc, err := s.desc.all()
	if err != nil {
		log.Print(err)
	}
	out := make([]Host, 0, len(hosts))
	for _, h := range hosts {
		dto := toDTO(h)
		dto.Description = desc[h.Alias]
		out = append(out, dto)
	}
	return out, nil
}

// Save adds a new host (originalAlias == "") or updates/renames an existing one.
func (s *HostService) Save(h Host, originalAlias string) error {
	h.Alias = strings.TrimSpace(h.Alias)
	h.HostName = strings.TrimSpace(h.HostName)
	h.Description = strings.TrimSpace(h.Description)
	if h.Alias == "" {
		return errors.New("alias can't be empty")
	}
	if h.HostName == "" {
		return errors.New("hostname can't be empty")
	}
	if h.Port < 0 || h.Port > 65535 {
		return fmt.Errorf("port must be between 0 and 65535, got %d", h.Port)
	}

	if originalAlias == "" {
		// Add fails on a duplicate alias, so a stale list cannot clobber a host added since.
		if _, err := s.st.Add(fromDTO(h)); err != nil {
			return err
		}
		return s.saveDescription("", h)
	}

	existing, ok, err := s.st.HostByAlias(originalAlias)
	if err != nil {
		return err
	}
	if !ok {
		return fmt.Errorf("no such host %q", originalAlias)
	}
	if h.Alias != originalAlias {
		// Rename keeps id, pin and frecency; it fails if the new alias is taken.
		if err := s.st.Rename(originalAlias, h.Alias); err != nil {
			return err
		}
	}
	// Overlay the editable fields onto the stored host so ID, Forwards, PinOrder, visits
	// and pin state survive the update.
	applyDTO(&existing, h)
	if _, err := s.st.Upsert(existing); err != nil {
		return err
	}
	return s.saveDescription(originalAlias, h)
}

// saveDescription runs after the host itself is stored, and says so when it fails.
func (s *HostService) saveDescription(originalAlias string, h Host) error {
	if err := s.desc.set(originalAlias, h.Alias, h.Description); err != nil {
		return fmt.Errorf("the host was saved, but not its description: %w", err)
	}
	return nil
}

// Delete removes a host by alias, and its description with it.
func (s *HostService) Delete(alias string) error {
	if err := s.st.Delete(alias); err != nil {
		return err
	}
	// The host is gone either way; a leftover description is harmless.
	if err := s.desc.set(alias, alias, ""); err != nil {
		log.Print(err)
	}
	return nil
}

// SetPinned pins or unpins a host.
func (s *HostService) SetPinned(alias string, pinned bool) error {
	return s.st.SetPinned(alias, pinned)
}

// ImportSSHConfig imports hosts from ~/.ssh/config and returns how many were added/refreshed.
func (s *HostService) ImportSSHConfig() (int, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return 0, err
	}
	return s.st.ImportSSHConfig(filepath.Join(home, ".ssh", "config"))
}

// toDTO converts a store host to its frontend view, without the Description. Tags is never nil.
func toDTO(h store.Host) Host {
	tags := make([]string, len(h.Tags))
	copy(tags, h.Tags)
	return Host{
		Alias:        h.Alias,
		HostName:     h.HostName,
		User:         h.User,
		Port:         h.Port,
		IdentityFile: h.IdentityFile,
		Group:        h.Group,
		Tags:         tags,
		DefaultDir:   h.DefaultDir,
		ProxyCommand: h.ProxyCommand,
		ProxyJump:    h.ProxyJump,
		Pinned:       h.Pinned,
		Visits:       h.Visits,
		LastConnect:  h.LastConnect,
	}
}

// fromDTO builds a store host carrying only the fields the DTO has. Port 0 is left for the
// store, whose Add and Upsert default it to 22.
func fromDTO(h Host) store.Host {
	var out store.Host
	applyDTO(&out, h)
	return out
}

// applyDTO copies the editable DTO fields onto dst and leaves everything else (ID, Forwards,
// PinOrder, Visits, LastConnect, pin state) untouched.
func applyDTO(dst *store.Host, h Host) {
	dst.Alias = h.Alias
	dst.HostName = h.HostName
	dst.User = h.User
	dst.Port = h.Port
	dst.IdentityFile = h.IdentityFile
	dst.Group = h.Group
	dst.Tags = append([]string(nil), h.Tags...)
	dst.DefaultDir = h.DefaultDir
	dst.ProxyCommand = h.ProxyCommand
	dst.ProxyJump = h.ProxyJump
}
