package services

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// agentConfigFile holds the agent settings in hui's config folder. ConfigLine is not stored:
// it follows the executable.
const agentConfigFile = "agent.json"

// Approval timeout bounds, in seconds (spec: 2 min default, 30 s to 30 min).
const (
	defaultApprovalTimeout = 120
	minApprovalTimeout     = 30
	maxApprovalTimeout     = 1800
)

// agentConfig is what agent.json holds.
type agentConfig struct {
	Enabled            bool              `json:"enabled"`
	ApprovalTimeoutSec int               `json:"approvalTimeoutSec"`
	HostLevels         map[string]string `json:"hostLevels"`
	FolderLevels       map[string]string `json:"folderLevels"`
}

// loadAgentConfig reads path; a missing or broken file gives the defaults (interface off).
func loadAgentConfig(path string) agentConfig {
	var c agentConfig
	if data, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(data, &c)
	}
	c.ApprovalTimeoutSec = clampTimeout(c.ApprovalTimeoutSec)
	c.HostLevels = cleanLevels(c.HostLevels)
	c.FolderLevels = cleanLevels(c.FolderLevels)
	return c
}

// clampTimeout keeps sec inside the allowed range; 0 means the default.
func clampTimeout(sec int) int {
	switch {
	case sec == 0:
		return defaultApprovalTimeout
	case sec < minApprovalTimeout:
		return minApprovalTimeout
	case sec > maxApprovalTimeout:
		return maxApprovalTimeout
	}
	return sec
}

// cleanLevels drops entries with an unknown level, so a hand-edited file can't invent one.
func cleanLevels(m map[string]string) map[string]string {
	out := make(map[string]string, len(m))
	for k, v := range m {
		if validLevel(v) {
			out[k] = v
		}
	}
	return out
}

func copyLevels(m map[string]string) map[string]string {
	out := make(map[string]string, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}

// setLevel sets key to level in m; "" removes it.
func setLevel(m map[string]string, key, level string) {
	if level == "" {
		delete(m, key)
		return
	}
	m[key] = level
}

// updateConfig changes the settings under the lock and writes agent.json.
func (a *AgentService) updateConfig(change func(*agentConfig)) error {
	a.mu.Lock()
	change(&a.cfg)
	data, err := json.MarshalIndent(a.cfg, "", "  ")
	a.mu.Unlock()
	if err != nil {
		return fmt.Errorf("agent: %w", err)
	}
	return writeFileAtomic(filepath.Join(a.dir, agentConfigFile), data)
}

// writeFileAtomic replaces path through a temp file in the same folder.
func writeFileAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("agent: %w", err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".agent-*.json")
	if err != nil {
		return fmt.Errorf("agent: %w", err)
	}
	_, werr := tmp.Write(data)
	cerr := tmp.Close()
	if werr == nil {
		werr = cerr
	}
	if werr == nil {
		werr = os.Rename(tmp.Name(), path)
	}
	if werr != nil {
		os.Remove(tmp.Name())
		return fmt.Errorf("agent: write %s: %w", path, werr)
	}
	return nil
}

// approvalTimeout is the current approval timeout.
func (a *AgentService) approvalTimeout() time.Duration {
	a.mu.Lock()
	defer a.mu.Unlock()
	return time.Duration(a.cfg.ApprovalTimeoutSec) * time.Second
}

// levelRank orders the levels; an unknown level ranks like off.
var levelRank = map[string]int{LevelOff: 0, LevelRead: 1, LevelAsk: 2, LevelTrusted: 3}

func validLevel(l string) bool {
	_, ok := levelRank[l]
	return ok
}

// atLeast reports whether level grants at least min.
func atLeast(level, min string) bool {
	return levelRank[level] >= levelRank[min]
}

// effectiveLevel is the level for a host: its own level wins over its folder's (in both
// directions), and a host with neither is off (ROLE-01, ROLE-02).
func effectiveLevel(c agentConfig, alias, folder string) string {
	if l, ok := c.HostLevels[alias]; ok {
		return l
	}
	if folder != "" {
		if l, ok := c.FolderLevels[folder]; ok {
			return l
		}
	}
	return LevelOff
}
