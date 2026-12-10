package services

import (
	"fmt"
	"strings"

	"github.com/p-arndt/hop/pkg/store"
)

// ListForwards returns the forwards defined on alias (never nil).
func (s *HostService) ListForwards(alias string) ([]Forward, error) {
	h, err := s.forwardHost(alias)
	if err != nil {
		return nil, err
	}
	out := make([]Forward, 0, len(h.Forwards))
	for _, f := range h.Forwards {
		out = append(out, toForwardDTO(f))
	}
	return out, nil
}

// AddForward validates and adds a forward to alias and returns it with its new ID.
func (s *HostService) AddForward(alias string, f Forward) (Forward, error) {
	h, err := s.forwardHost(alias)
	if err != nil {
		return Forward{}, err
	}
	sf, err := forwardFromDTO(h.ID, f)
	if err != nil {
		return Forward{}, err
	}
	id, err := s.st.AddForward(h.ID, sf)
	if err != nil {
		return Forward{}, err
	}
	// Read back the stored definition: the store normalizes it (e.g. "*" becomes "0.0.0.0").
	h, err = s.forwardHost(alias)
	if err != nil {
		return Forward{}, err
	}
	for _, stored := range h.Forwards {
		if stored.ID == id {
			return toForwardDTO(stored), nil
		}
	}
	return Forward{}, fmt.Errorf("add forward: %d not found on %q after adding", id, alias)
}

// UpdateForward replaces an existing forward (matched by f.ID) on alias.
func (s *HostService) UpdateForward(alias string, f Forward) error {
	h, err := s.forwardHost(alias)
	if err != nil {
		return err
	}
	sf, err := forwardFromDTO(h.ID, f)
	if err != nil {
		return err
	}
	return s.st.UpdateForward(sf)
}

// DeleteForward removes a forward from alias.
func (s *HostService) DeleteForward(alias string, id int64) error {
	h, err := s.forwardHost(alias)
	if err != nil {
		return err
	}
	return s.st.DeleteForward(h.ID, id)
}

// forwardHost looks up alias for its store record, which carries the forwards and the ID they hang off.
func (s *HostService) forwardHost(alias string) (store.Host, error) {
	h, ok, err := s.st.HostByAlias(alias)
	if err != nil {
		return store.Host{}, err
	}
	if !ok {
		return store.Host{}, fmt.Errorf("unknown host %q", alias)
	}
	return h, nil
}

// forwardFromDTO builds a validated store forward for hostID. A blank bind host means 127.0.0.1
// and a blank target host means localhost.
func forwardFromDTO(hostID int64, f Forward) (store.Forward, error) {
	kind := store.ForwardKind(f.Kind)
	if kind != store.ForwardLocal && kind != store.ForwardRemote {
		return store.Forward{}, fmt.Errorf("forward kind must be \"local\" or \"remote\", got %q", f.Kind)
	}
	sf := store.Forward{
		ID:         f.ID,
		HostID:     hostID,
		Kind:       kind,
		BindHost:   strings.TrimSpace(f.BindHost),
		BindPort:   f.BindPort,
		TargetHost: strings.TrimSpace(f.TargetHost),
		TargetPort: f.TargetPort,
	}
	if sf.BindHost == "" {
		sf.BindHost = "127.0.0.1"
	}
	if sf.TargetHost == "" {
		sf.TargetHost = "localhost"
	}
	if err := sf.Validate(); err != nil {
		return store.Forward{}, err
	}
	return sf, nil
}

// toForwardDTO converts a store forward to its frontend view.
func toForwardDTO(f store.Forward) Forward {
	return Forward{
		ID:         f.ID,
		Kind:       string(f.Kind),
		BindHost:   f.BindHost,
		BindPort:   f.BindPort,
		TargetHost: f.TargetHost,
		TargetPort: f.TargetPort,
	}
}
