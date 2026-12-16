package services

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/p-arndt/hop/pkg/store"
	"hui/internal/mcpbridge"
)

// SPIKE: AgentService is the frontend's handle on the agent interface (MCP).
// Spec draft: .spike-spec/features/mcp.md, appr.md, aud.md, shared/roles.md.
//
// While the interface is on, the app listens on a unix socket in its config folder; `hui mcp`
// (internal/mcpbridge) pipes an MCP client's stdio into it. Every accepted connection is one
// MCP session (agent_server.go) whose tools run on the user's own connections (agent_tools.go).

// AgentService runs the MCP endpoint for `hui mcp` and holds levels, requests, clients and activity.
type AgentService struct {
	emit func(name string, data any)
	// The host store, connections and remote execution; replaced in tests.
	hosts    func() ([]store.Host, error)
	status   func(alias string) ConnStatus
	connect  func(alias string) (ConnectResult, error)
	run      func(ctx context.Context, alias, cmd string, timeout time.Duration, limit int) (execResult, error)
	resolve  func(ctx context.Context, alias, p string) (string, error)
	readText func(alias, resolved string, max int64) ([]byte, error)

	dir      string // <config dir>/hui: agent.json and the activity log
	sockPath string
	exe      string // for ConfigLine

	mu        sync.Mutex
	cfg       agentConfig
	listener  net.Listener
	clients   map[string]*agentClient
	nameCount map[string]int // reported client name -> clients allowed under it so far
	pending   map[string]*pendingRequest
	active    map[string]int // alias -> tool calls running there now
	activity  []AgentActivity

	logMu sync.Mutex // serializes writes to the activity log file

	notify *agentNotifier // set once at startup by SetAgentNotifier; nil in tests
}

// errSocketTaken: another hui already serves the agent interface on this account.
var errSocketTaken = errors.New("agent: another hui is already serving the agent interface")

// NewAgentService wires the agent interface to the host store and the session service.
func NewAgentService(sessions *SessionService) (*AgentService, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return nil, fmt.Errorf("agent: config dir: %w", err)
	}
	sock, err := mcpbridge.SocketPath()
	if err != nil {
		return nil, err
	}
	a := newAgentService(filepath.Join(dir, "hui"), sock, defaultEmit)
	a.hosts = sessions.st.Hosts
	a.connect = sessions.Connect
	a.run = sessions.agentExec
	a.resolve = sessions.agentResolve
	a.readText = sessions.agentReadFile
	a.status = func(alias string) ConnStatus {
		if st, ok := sessions.Status()[alias]; ok {
			return st
		}
		return StatusIdle
	}
	if exe, err := os.Executable(); err == nil {
		a.exe = exe
	}
	return a, nil
}

func newAgentService(dir, sockPath string, emit func(string, any)) *AgentService {
	return &AgentService{
		emit:    emit,
		hosts:   func() ([]store.Host, error) { return nil, nil },
		status:  func(string) ConnStatus { return StatusIdle },
		connect: func(string) (ConnectResult, error) { return ConnectResult{}, errors.New("no sessions") },
		run: func(context.Context, string, string, time.Duration, int) (execResult, error) {
			return execResult{}, errors.New("no sessions")
		},
		resolve:   func(context.Context, string, string) (string, error) { return "", errors.New("no sessions") },
		readText:  func(string, string, int64) ([]byte, error) { return nil, errors.New("no sessions") },
		dir:       dir,
		sockPath:  sockPath,
		exe:       "hui",
		cfg:       loadAgentConfig(filepath.Join(dir, agentConfigFile)),
		clients:   make(map[string]*agentClient),
		nameCount: make(map[string]int),
		pending:   make(map[string]*pendingRequest),
		active:    make(map[string]int),
	}
}

// ServiceStartup starts listening if the interface was left on.
func (a *AgentService) ServiceStartup(context.Context, application.ServiceOptions) error {
	a.mu.Lock()
	on := a.cfg.Enabled
	a.mu.Unlock()
	if on {
		if err := a.listen(); err != nil {
			// The setting stays on; the next start (or toggling it) tries again.
			log.Printf("agent: %v", err)
		}
	}
	return nil
}

// ServiceShutdown drops every client and stops listening; the setting itself is kept.
func (a *AgentService) ServiceShutdown() error {
	a.teardown()
	return nil
}

// Settings returns the current agent settings.
func (a *AgentService) Settings() (AgentSettings, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return AgentSettings{
		Enabled:            a.cfg.Enabled,
		ApprovalTimeoutSec: a.cfg.ApprovalTimeoutSec,
		HostLevels:         copyLevels(a.cfg.HostLevels),
		FolderLevels:       copyLevels(a.cfg.FolderLevels),
		ConfigLine:         `"` + a.exe + `" mcp`,
	}, nil
}

// SetEnabled turns the agent interface on or off. Off acts like Kill.
func (a *AgentService) SetEnabled(on bool) error {
	if !on {
		return a.Kill()
	}
	if err := a.listen(); err != nil {
		return err
	}
	err := a.updateConfig(func(c *agentConfig) { c.Enabled = true })
	a.emitState()
	return err
}

// SetApprovalTimeout sets the approval timeout in seconds (clamped to 30..1800).
func (a *AgentService) SetApprovalTimeout(sec int) error {
	return a.updateConfig(func(c *agentConfig) { c.ApprovalTimeoutSec = clampTimeout(sec) })
}

// SetHostLevel sets a host's own level; "" removes it so the host inherits its folder's level.
func (a *AgentService) SetHostLevel(alias, level string) error {
	if level != "" && !validLevel(level) {
		return fmt.Errorf("agent: unknown level %q", level)
	}
	return a.updateConfig(func(c *agentConfig) { setLevel(c.HostLevels, alias, level) })
}

// SetFolderLevel sets a folder's level; "" or "off" means off.
func (a *AgentService) SetFolderLevel(folder, level string) error {
	if level != "" && !validLevel(level) {
		return fmt.Errorf("agent: unknown level %q", level)
	}
	if level == LevelOff {
		level = ""
	}
	return a.updateConfig(func(c *agentConfig) { setLevel(c.FolderLevels, folder, level) })
}

// EffectiveLevels maps every host alias to the level that applies to it.
func (a *AgentService) EffectiveLevels() (map[string]string, error) {
	hosts, err := a.hosts()
	if err != nil {
		return map[string]string{}, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	out := make(map[string]string, len(hosts))
	for _, h := range hosts {
		out[h.Alias] = effectiveLevel(a.cfg, h.Alias, h.Group)
	}
	return out, nil
}

// State returns the current state (same payload as EventAgentState).
func (a *AgentService) State() AgentState {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.stateLocked()
}

// Pending returns the open requests, oldest first.
func (a *AgentService) Pending() []AgentRequest {
	a.mu.Lock()
	out := make([]AgentRequest, 0, len(a.pending))
	for _, p := range a.pending {
		out = append(out, p.req)
	}
	a.mu.Unlock()
	sort.Slice(out, func(i, j int) bool {
		if out[i].CreatedAt != out[j].CreatedAt {
			return out[i].CreatedAt < out[j].CreatedAt
		}
		return out[i].ID < out[j].ID
	})
	return out
}

// Answer settles an open request. note is passed to the agent on decline.
func (a *AgentService) Answer(id string, allow bool, note string) error {
	outcome := OutcomeDeclined
	if allow {
		outcome, note = OutcomeAllowed, ""
	}
	if !a.settle(id, outcome, note) {
		return fmt.Errorf("agent: no open request %q", id)
	}
	return nil
}

// DisconnectClient drops one client and aborts its running tool calls.
func (a *AgentService) DisconnectClient(id string) error {
	a.mu.Lock()
	c := a.clients[id]
	a.mu.Unlock()
	if c == nil {
		return fmt.Errorf("agent: no client %q", id)
	}
	a.removeClient(c)
	return nil
}

// Kill disconnects all clients, aborts everything, declines all requests and turns the interface off.
func (a *AgentService) Kill() error {
	a.teardown()
	err := a.updateConfig(func(c *agentConfig) { c.Enabled = false })
	a.emitState()
	return err
}

// Activity returns the recorded tool calls, newest first.
func (a *AgentService) Activity() []AgentActivity {
	a.mu.Lock()
	defer a.mu.Unlock()
	out := make([]AgentActivity, len(a.activity))
	for i, e := range a.activity {
		out[len(a.activity)-1-i] = e
	}
	return out
}

// OpenActivityLog opens the activity log file with the OS.
func (a *AgentService) OpenActivityLog() error {
	p := a.activityPath()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return fmt.Errorf("agent: %w", err)
	}
	// Created empty if nothing was logged yet, so the OS has something to open.
	f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("agent: %w", err)
	}
	f.Close()
	app := application.Get()
	if app == nil {
		return errors.New("agent: no application")
	}
	return app.Browser.OpenFile(p)
}

// teardown stops listening, drops every client and settles every open request as removed.
// The enabled setting is left alone: Kill turns it off, ServiceShutdown keeps it.
func (a *AgentService) teardown() {
	a.mu.Lock()
	ln := a.listener
	a.listener = nil
	clients := make([]*agentClient, 0, len(a.clients))
	for _, c := range a.clients {
		clients = append(clients, c)
	}
	ids := make([]string, 0, len(a.pending))
	for id := range a.pending {
		ids = append(ids, id)
	}
	a.mu.Unlock()

	if ln != nil {
		ln.Close() // a UnixListener from net.Listen removes its socket file on close
	}
	for _, id := range ids {
		a.settle(id, OutcomeRemoved, "")
	}
	for _, c := range clients {
		a.removeClient(c)
	}
}

// stateLocked builds the AgentState. Caller holds a.mu.
func (a *AgentService) stateLocked() AgentState {
	st := AgentState{
		Enabled:     a.cfg.Enabled,
		Clients:     []AgentClient{},
		Pending:     len(a.pending),
		ActiveHosts: []string{},
		UsedHosts:   []string{},
	}
	used := make(map[string]bool)
	for _, c := range a.clients {
		if !c.allowed {
			continue
		}
		st.Clients = append(st.Clients, AgentClient{ID: c.id, Name: c.name, ConnectedAt: c.connectedAt})
		for alias := range c.used {
			used[alias] = true
		}
	}
	sort.Slice(st.Clients, func(i, j int) bool { return st.Clients[i].ConnectedAt < st.Clients[j].ConnectedAt })
	for alias, n := range a.active {
		if n > 0 {
			st.ActiveHosts = append(st.ActiveHosts, alias)
		}
	}
	for alias := range used {
		st.UsedHosts = append(st.UsedHosts, alias)
	}
	sort.Strings(st.ActiveHosts)
	sort.Strings(st.UsedHosts)
	return st
}

// emitState sends the current state. Never called with a.mu held.
func (a *AgentService) emitState() {
	a.send(EventAgentState, a.State())
}

// send emits through the (replaceable) emit hook, if one is set.
func (a *AgentService) send(name string, data any) {
	if a.emit != nil {
		a.emit(name, data)
	}
}
