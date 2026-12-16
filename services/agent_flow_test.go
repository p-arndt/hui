package services

import (
	"context"
	"net"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/p-arndt/hop/pkg/store"
)

// fakeRemote stands in for the connections and the remote side.
type fakeRemote struct {
	mu        sync.Mutex
	connected map[string]bool
	hostkey   map[string]bool
	ran       []string
}

func (f *fakeRemote) install(a *AgentService) {
	a.status = func(alias string) ConnStatus {
		f.mu.Lock()
		defer f.mu.Unlock()
		if f.connected[alias] {
			return StatusConnected
		}
		return StatusIdle
	}
	a.connect = func(alias string) (ConnectResult, error) {
		f.mu.Lock()
		defer f.mu.Unlock()
		if f.hostkey[alias] {
			return ConnectResult{Kind: "hostkey"}, nil
		}
		f.connected[alias] = true
		return ConnectResult{Kind: "ok"}, nil
	}
	a.run = func(_ context.Context, _, cmd string, timeout time.Duration, limit int) (execResult, error) {
		f.mu.Lock()
		f.ran = append(f.ran, cmd)
		f.mu.Unlock()
		r := execResult{exitCode: 0, timeout: timeout, stdout: &cappedBuffer{limit: limit}, stderr: &cappedBuffer{limit: limit}}
		r.stdout.Write([]byte("fine\n"))
		return r, nil
	}
	a.resolve = func(_ context.Context, _, p string) (string, error) {
		return "/home/u/" + strings.TrimPrefix(p, "~/"), nil
	}
	a.readText = func(string, string, int64) ([]byte, error) { return []byte("A=1\n"), nil }
}

func (f *fakeRemote) commands() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.ran...)
}

// startSession serves one connection and connects an MCP client that the user allowed.
func startSession(t *testing.T, a *AgentService, ev *eventLog) *mcp.ClientSession {
	t.Helper()
	srv, cli := net.Pipe()
	go a.serve(nil, srv)
	go func() { r := <-ev.requests; a.Answer(r.ID, true, "") }()
	cs, err := mcp.NewClient(&mcp.Implementation{Name: "flow", Version: "1"}, nil).Connect(context.Background(), &mcp.IOTransport{Reader: cli, Writer: cli}, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { cs.Close() })
	return cs
}

// callAsync starts a tool call; the returned func waits for its text and error flag.
func callAsync(t *testing.T, cs *mcp.ClientSession, name string, args map[string]any) func() (string, bool) {
	ch := make(chan *mcp.CallToolResult, 1)
	go func() {
		res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
		if err != nil {
			t.Errorf("%s: %v", name, err)
			res = &mcp.CallToolResult{IsError: true}
		}
		ch <- res
	}()
	return func() (string, bool) {
		select {
		case res := <-ch:
			var b strings.Builder
			for _, c := range res.Content {
				if tc, ok := c.(*mcp.TextContent); ok {
					b.WriteString(tc.Text)
				}
			}
			return b.String(), res.IsError
		case <-time.After(10 * time.Second):
			t.Fatalf("%s: no result", name)
			return "", true
		}
	}
}

func nextRequest(t *testing.T, ev *eventLog) AgentRequest {
	t.Helper()
	select {
	case r := <-ev.requests:
		return r
	case <-time.After(10 * time.Second):
		t.Fatal("no request")
		return AgentRequest{}
	}
}

func TestToolApprovalFlow(t *testing.T) {
	a, ev := newTestAgent(t)
	f := &fakeRemote{connected: map[string]bool{}, hostkey: map[string]bool{"newbox": true}}
	f.install(a)
	a.hosts = func() ([]store.Host, error) { return []store.Host{{Alias: "web"}, {Alias: "newbox"}}, nil }
	a.cfg.HostLevels = map[string]string{"web": LevelAsk, "newbox": LevelRead}
	cs := startSession(t, a, ev)

	// Not connected: first the connect, then the exact command. Declined: nothing runs.
	wait := callAsync(t, cs, "run_command", map[string]any{"alias": "web", "command": "systemctl restart nginx", "reason": "fix"})
	if r := nextRequest(t, ev); r.Kind != RequestConnect || r.Alias != "web" || r.ClientName != "flow #1" {
		t.Fatalf("first request = %+v", r)
	} else {
		a.Answer(r.ID, true, "")
	}
	r := nextRequest(t, ev)
	if r.Kind != RequestCommand || r.Command != "systemctl restart nginx" || r.Reason != "fix" {
		t.Fatalf("command request = %+v", r)
	}
	a.Answer(r.ID, false, "not in business hours")
	if text, isErr := wait(); !isErr || text != "declined by user: not in business hours" {
		t.Fatalf("declined result = %q", text)
	}
	if len(f.commands()) != 0 {
		t.Fatalf("ran after decline: %v", f.commands())
	}
	if acts := a.Activity(); acts[0].Decision != OutcomeDeclined || acts[0].Detail != "systemctl restart nginx" {
		t.Fatalf("activity = %+v", acts[0])
	}

	// Connected now: only the command is asked, and exactly it runs.
	wait = callAsync(t, cs, "run_command", map[string]any{"alias": "web", "command": "uptime", "reason": "load"})
	r = nextRequest(t, ev)
	if r.Kind != RequestCommand {
		t.Fatalf("request = %+v", r)
	}
	a.Answer(r.ID, true, "")
	if text, isErr := wait(); isErr || !strings.Contains(text, "exit code: 0") || !strings.Contains(text, "fine") {
		t.Fatalf("allowed result = %q", text)
	}
	if cmds := f.commands(); len(cmds) != 1 || cmds[0] != "uptime" {
		t.Fatalf("ran %v", cmds)
	}
	if acts := a.Activity(); acts[0].Decision != OutcomeAllowed || acts[0].ExitCode != 0 {
		t.Fatalf("activity = %+v", acts[0])
	}

	// A sensitive path needs approval, showing the resolved path.
	wait = callAsync(t, cs, "read_file", map[string]any{"alias": "web", "path": "~/.env"})
	r = nextRequest(t, ev)
	if r.Kind != RequestSensitive || r.Path != "/home/u/.env" {
		t.Fatalf("sensitive request = %+v", r)
	}
	a.Answer(r.ID, true, "")
	if text, isErr := wait(); isErr || !strings.Contains(text, "A=1") {
		t.Fatalf("read_file = %q", text)
	}

	// A plain read on a connected host runs without asking.
	if text, isErr := callAsync(t, cs, "disk_usage", map[string]any{"alias": "web"})(); isErr || !strings.Contains(text, "fine") {
		t.Fatalf("disk_usage = %q", text)
	}
	if acts := a.Activity(); acts[0].Decision != "auto" {
		t.Fatalf("activity = %+v", acts[0])
	}

	// An unknown host key is not trusted on the agent's behalf.
	wait = callAsync(t, cs, "host_info", map[string]any{"alias": "newbox"})
	a.Answer(nextRequest(t, ev).ID, true, "")
	if text, _ := wait(); text != "unknown host key: connect to newbox once in hui and trust it" {
		t.Fatalf("hostkey result = %q", text)
	}

	// An empty alias is just an unknown host, and asks nothing.
	if text, isErr := callAsync(t, cs, "disk_usage", map[string]any{"alias": ""})(); !isErr || text != `unknown host ""` {
		t.Fatalf("empty alias = %q", text)
	}
	if text, isErr := callAsync(t, cs, "list_hosts", map[string]any{"reason": "look"})(); isErr || !strings.Contains(text, `"newbox"`) {
		t.Fatalf("list_hosts with reason = %q", text)
	}
	select {
	case r := <-ev.requests:
		t.Fatalf("unexpected request %+v", r)
	default:
	}
	if st := a.State(); len(st.UsedHosts) != 2 || len(st.ActiveHosts) != 0 {
		t.Fatalf("state = %+v", st)
	}
}
