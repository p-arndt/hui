package services

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/p-arndt/hop/pkg/store"
)

// HostService exposes the fleet (~/.ssh/hop.config, shared with the hop TUI).
type HostService struct {
	st *store.Store
}

func NewHostService(st *store.Store) *HostService { return &HostService{st: st} }

// List returns all hosts, pinned first then frecency order (store order).
func (s *HostService) List() ([]Host, error) {
	hosts, err := s.st.Hosts()
	if err != nil {
		return nil, err
	}
	out := make([]Host, 0, len(hosts))
	for _, h := range hosts {
		out = append(out, toDTO(h))
	}
	return out, nil
}

// Save adds a new host (originalAlias == "") or updates/renames an existing one.
func (s *HostService) Save(h Host, originalAlias string) error {
	h.Alias = strings.TrimSpace(h.Alias)
	h.HostName = strings.TrimSpace(h.HostName)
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
		return nil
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
	_, err = s.st.Upsert(existing)
	return err
}

// Delete removes a host by alias.
func (s *HostService) Delete(alias string) error {
	return s.st.Delete(alias)
}

// SetPinned pins or unpins a host.
func (s *HostService) SetPinned(alias string, pinned bool) error {
	return s.st.SetPinned(alias, pinned)
}

// OpenInVSCode opens the host in VS Code Remote-SSH, in dir if it is not empty (the shell's
// working directory), else in VS Code's default folder for the host.
func (s *HostService) OpenInVSCode(alias, dir string) error {
	if _, ok, err := s.st.HostByAlias(alias); err != nil {
		return err
	} else if !ok {
		return fmt.Errorf("unknown host %q", alias)
	}
	// VS Code finds the host only through the Include line in ~/.ssh/config.
	if err := s.st.IncludeWarning(); err != nil {
		return fmt.Errorf("VS Code cannot find %s: %w", alias, err)
	}
	if strings.ContainsFunc(dir, func(r rune) bool { return r < 0x20 || r == 0x7f }) {
		dir = ""
	}
	return openVSCode(alias, dir)
}

// Folders returns the folder names in order, empty folders included.
func (s *HostService) Folders() []string {
	f := s.st.Folders()
	if f == nil {
		return []string{}
	}
	return f
}

// AddFolder creates an empty folder at the end.
func (s *HostService) AddFolder(name string) error { return s.st.AddFolder(name) }

// RenameFolder renames a folder and moves its hosts with it.
func (s *HostService) RenameFolder(oldName, newName string) error {
	return s.st.RenameFolder(oldName, newName)
}

// FolderJumps maps each folder that has a jump host to it.
func (s *HostService) FolderJumps() map[string]string {
	out := map[string]string{}
	for _, name := range s.st.Folders() {
		if jump := s.st.FolderProxyJump(name); jump != "" {
			out[name] = jump
		}
	}
	return out
}

// SetFolderJump sets the jump host for the folder's hosts that set none of their own; blank clears it.
func (s *HostService) SetFolderJump(name, jump string) error {
	return s.st.SetFolderProxyJump(name, jump)
}

// DeleteFolder removes a folder; its hosts move to "no folder", none is deleted.
func (s *HostService) DeleteFolder(name string) error { return s.st.DeleteFolder(name) }

// OrderUpdate is a manual-order change; nil fields are left alone.
type OrderUpdate struct {
	// Folders is the folder order.
	Folders []string `json:"folders"`
	// Pinned is the order of the pinned hosts.
	Pinned []string `json:"pinned"`
	// Groups maps a folder ("" = no folder) to its hosts in order; listed hosts move there.
	Groups map[string][]string `json:"groups"`
}

// ApplyOrder writes a manual order: the folder order, the pinned order and, per folder,
// which hosts it holds in which order. Empty fields change nothing. Everything is checked
// before anything is written, so a bad update leaves the order as it was.
func (s *HostService) ApplyOrder(u OrderUpdate) error {
	if err := s.checkOrder(u); err != nil {
		return err
	}
	if len(u.Folders) > 0 {
		if err := s.st.SetFolderOrder(u.Folders); err != nil {
			return err
		}
	}
	for group, aliases := range u.Groups {
		if err := s.st.SetHostOrder(group, aliases); err != nil {
			return err
		}
	}
	if len(u.Pinned) > 0 {
		return s.setPinOrder(u.Pinned)
	}
	return nil
}

// checkOrder rejects an update naming an unknown folder or host, or an unpinned host in the
// pinned order.
func (s *HostService) checkOrder(u OrderUpdate) error {
	folders := map[string]bool{}
	for _, f := range s.st.Folders() {
		folders[f] = true
	}
	for _, f := range u.Folders {
		if !folders[f] {
			return fmt.Errorf("folder order: no such folder %q", f)
		}
	}
	hosts, err := s.st.Hosts()
	if err != nil {
		return err
	}
	pinned := make(map[string]bool, len(hosts))
	for _, h := range hosts {
		pinned[h.Alias] = h.Pinned
	}
	for _, aliases := range u.Groups {
		for _, a := range aliases {
			if _, ok := pinned[a]; !ok {
				return fmt.Errorf("host order: no such host %q", a)
			}
		}
	}
	for _, a := range u.Pinned {
		if !pinned[a] {
			return fmt.Errorf("pin order: %q is not pinned", a)
		}
	}
	return nil
}

// setPinOrder moves the pinned hosts into the given order, one MovePin each.
func (s *HostService) setPinOrder(aliases []string) error {
	for want, alias := range aliases {
		hosts, err := s.st.Hosts()
		if err != nil {
			return err
		}
		at := -1
		for i, h := range hosts { // Hosts() lists pinned hosts first, in pin order.
			if !h.Pinned {
				break
			}
			if h.Alias == alias {
				at = i
				break
			}
		}
		if at < 0 {
			return fmt.Errorf("pin order: %q is not pinned", alias)
		}
		if at != want {
			if _, err := s.st.MovePin(alias, want-at); err != nil {
				return err
			}
		}
	}
	return nil
}

// ImportSSHConfig imports hosts from ~/.ssh/config and returns how many were added/refreshed.
func (s *HostService) ImportSSHConfig() (int, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return 0, err
	}
	return s.st.ImportSSHConfig(filepath.Join(home, ".ssh", "config"))
}

// toDTO converts a store host to its frontend view. Tags is never nil.
func toDTO(h store.Host) Host {
	tags := make([]string, len(h.Tags))
	copy(tags, h.Tags)
	return Host{
		Alias:           h.Alias,
		HostName:        h.HostName,
		User:            h.User,
		Port:            h.Port,
		IdentityFile:    h.IdentityFile,
		Group:           h.Group,
		Description:     h.Description,
		Tags:            tags,
		DefaultDir:      h.DefaultDir,
		StartupCommand:  h.StartupCommand,
		ProxyCommand:    h.ProxyCommand,
		ProxyJump:       h.ProxyJump,
		FolderProxyJump: h.FolderProxyJump,
		Pinned:          h.Pinned,
		PinOrder:        h.PinOrder,
		Order:           h.Order,
		Visits:          h.Visits,
		LastConnect:     h.LastConnect,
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
	dst.Description = h.Description
	dst.Tags = append([]string(nil), h.Tags...)
	dst.DefaultDir = h.DefaultDir
	dst.StartupCommand = h.StartupCommand
	dst.ProxyCommand = h.ProxyCommand
	dst.ProxyJump = h.ProxyJump
}
