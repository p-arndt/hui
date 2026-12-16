package services

import (
	"context"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/p-arndt/hop/pkg/store"
)

// eventLog collects emitted events; requests also go to a channel so a test can answer them.
type eventLog struct {
	mu       sync.Mutex
	names    []string
	requests chan AgentRequest
}

func (l *eventLog) emit(name string, data any) {
	l.mu.Lock()
	l.names = append(l.names, name)
	l.mu.Unlock()
	if r, ok := data.(AgentRequest); ok {
		l.requests <- r
	}
}

func newTestAgent(t *testing.T) (*AgentService, *eventLog) {
	t.Helper()
	ev := &eventLog{requests: make(chan AgentRequest, 32)}
	a := newAgentService(t.TempDir(), "", ev.emit)
	return a, ev
}

type nopCloser struct{}

func (nopCloser) Close() error { return nil }

func newTestClient(a *AgentService, name string) *agentClient {
	ctx, cancel := context.WithCancel(context.Background())
	c := &agentClient{id: newID(), conn: nopCloser{}, ctx: ctx, cancel: cancel, decided: make(chan struct{}), used: map[string]bool{}, allowed: true, name: name}
	a.mu.Lock()
	a.clients[c.id] = c
	a.mu.Unlock()
	return c
}

func TestEffectiveLevel(t *testing.T) {
	cfg := agentConfig{
		HostLevels:   map[string]string{"web": LevelAsk, "locked": LevelOff},
		FolderLevels: map[string]string{"prod": LevelRead},
	}
	cases := []struct{ alias, folder, want string }{
		{"web", "prod", LevelAsk},    // own level wins upwards
		{"locked", "prod", LevelOff}, // and downwards
		{"db", "prod", LevelRead},    // inherits the folder
		{"db", "", LevelOff},         // neither
		{"db", "staging", LevelOff},  // folder without a level
		{"web", "", LevelAsk},        // own level without folder
	}
	for _, c := range cases {
		if got := effectiveLevel(cfg, c.alias, c.folder); got != c.want {
			t.Errorf("effectiveLevel(%q, %q) = %q, want %q", c.alias, c.folder, got, c.want)
		}
	}
}

func TestLoadAgentConfigDefaultsAndClamp(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, agentConfigFile)
	if c := loadAgentConfig(p); c.Enabled || c.ApprovalTimeoutSec != defaultApprovalTimeout {
		t.Fatalf("defaults = %+v", c)
	}
	os.WriteFile(p, []byte(`{"enabled":true,"approvalTimeoutSec":5,"hostLevels":{"a":"read","b":"root"}}`), 0o600)
	c := loadAgentConfig(p)
	if !c.Enabled || c.ApprovalTimeoutSec != minApprovalTimeout {
		t.Fatalf("loaded = %+v", c)
	}
	if _, ok := c.HostLevels["b"]; ok || c.HostLevels["a"] != LevelRead {
		t.Fatalf("levels = %v, want only a=read", c.HostLevels)
	}
	if clampTimeout(99999) != maxApprovalTimeout {
		t.Fatal("clamp max")
	}
}

func TestSettingsPersist(t *testing.T) {
	a, _ := newTestAgent(t)
	if err := a.SetFolderLevel("prod", LevelRead); err != nil {
		t.Fatal(err)
	}
	if err := a.SetHostLevel("web", "root"); err == nil {
		t.Fatal("unknown level accepted")
	}
	a.SetHostLevel("web", LevelAsk)
	a.SetHostLevel("web", "")
	b := newAgentService(a.dir, "", nil)
	s, _ := b.Settings()
	if s.FolderLevels["prod"] != LevelRead || len(s.HostLevels) != 0 || !strings.HasSuffix(s.ConfigLine, `" mcp`) {
		t.Fatalf("reloaded settings = %+v", s)
	}
}

func TestIsSensitive(t *testing.T) {
	yes := []string{
		"/srv/app/.env", "/srv/app/.env.production", "/etc/nginx/cert.pem", "/home/u/server.KEY",
		"/home/u/.ssh/id_ed25519", "/home/u/id_rsa", "/home/u/.ssh/config", "/root/.ssh/somekey",
		"/etc/shadow", "/etc/gshadow", "/etc/ssl/private/site.crt", "/srv/db_password.txt",
		"/srv/MySecrets.yml", "/home/u/.docker/config.json", "/home/u/.kube/config",
		"/home/u/.aws/credentials", "/home/u/.netrc", "/home/u/.pgpass", "/home/u/.git-credentials",
		"/home/u/vault.kdbx", "/home/u/.ssh",
	}
	no := []string{
		"/home/u/.ssh/id_ed25519.pub", "/home/u/.ssh/known_hosts", "/home/u/.ssh/authorized_keys",
		"/etc/passwd", "/var/log/syslog", "/srv/app/env.go", "/etc/ssl/certs/ca.pem.txt", "/home/u/.environment",
		"/etc/ssl/private-not",
	}
	for _, p := range yes {
		if !isSensitive(p) {
			t.Errorf("isSensitive(%q) = false, want true", p)
		}
	}
	for _, p := range no {
		if isSensitive(p) {
			t.Errorf("isSensitive(%q) = true, want false", p)
		}
	}
}

func TestParamValidation(t *testing.T) {
	bad := map[string]func() error{
		"unit with ;":       func() error { _, err := cmdJournal("nginx;rm -rf /", "", 0); return err },
		"unit starting -":   func() error { _, err := cmdJournal("-x", "", 0); return err },
		"since in weeks":    func() error { _, err := cmdJournal("", "1w", 0); return err },
		"lines too many":    func() error { _, err := cmdJournal("", "", 5001); return err },
		"lines negative":    func() error { _, err := cmdDockerLogs("web", -1, ""); return err },
		"container with $":  func() error { _, err := cmdDockerLogs("web$(id)", 10, ""); return err },
		"container empty":   func() error { _, err := cmdDockerLogs("", 10, ""); return err },
		"sort":              func() error { _, err := cmdProcesses("io", 5); return err },
		"processes n":       func() error { _, err := cmdProcesses("cpu", 1000); return err },
		"path empty":        func() error { _, err := remotePath(""); return err },
		"path with newline": func() error { _, err := remotePath("/tmp/a\nb"); return err },
		"path with NUL":     func() error { _, err := remotePath("/tmp/a\x00"); return err },
		"path ~user":        func() error { _, err := remotePath("~root/x"); return err },
	}
	for name, f := range bad {
		if f() == nil {
			t.Errorf("%s: accepted", name)
		}
	}

	cmd, err := cmdJournal("nginx.service", "2h", 0)
	if err != nil || !strings.Contains(cmd, `-u '\''nginx.service'\''`) || !strings.Contains(cmd, "--since=-2h") || !strings.Contains(cmd, "-n 100") {
		t.Errorf("cmdJournal = %q, %v", cmd, err)
	}
	cmd, err = cmdDockerLogs("web-1", 50, "1d")
	if err != nil || !strings.Contains(cmd, "--since 24h") || !strings.Contains(cmd, "--tail 50") {
		t.Errorf("cmdDockerLogs = %q, %v", cmd, err)
	}
	if q, _ := remotePath("~/a'b"); q != `"$HOME"/'a'\''b'` {
		t.Errorf("remotePath(~/a'b) = %s", q)
	}
	if q, _ := remotePath("/x y/$(id)"); q != `'/x y/$(id)'` {
		t.Errorf("remotePath quoted = %s", q)
	}
}

func TestCappedBufferAndFormat(t *testing.T) {
	b := &cappedBuffer{limit: 4}
	n, _ := b.Write([]byte("abcdef"))
	if n != 6 || b.String() != "abcd" || b.cut() != 2 || b.size() != 6 {
		t.Fatalf("buffer = %q cut %d", b.String(), b.cut())
	}
	r := execResult{exitCode: 1, stdout: b, stderr: &cappedBuffer{limit: 100}}
	r.stderr.Write([]byte("sudo: a terminal is required to read the password\n"))
	out := r.format()
	for _, want := range []string{"exit code: 1", "--- stdout (6 bytes) ---", "stdout cut: 2 bytes", "--- stderr", "waited for input"} {
		if !strings.Contains(out, want) {
			t.Errorf("format() missing %q in:\n%s", want, out)
		}
	}
	r = execResult{timedOut: true, timeout: time.Minute, exitCode: -1, stdout: &cappedBuffer{limit: 1}, stderr: &cappedBuffer{limit: 1}}
	if !strings.Contains(r.format(), "time limit of 1m0s reached") {
		t.Errorf("timeout not reported: %s", r.format())
	}
}

func TestRequestAnswerAndNote(t *testing.T) {
	a, ev := newTestAgent(t)
	c := newTestClient(a, "agent #1")
	go func() {
		r := <-ev.requests
		if len(a.Pending()) != 1 || a.State().Pending != 1 {
			t.Errorf("pending not visible")
		}
		a.Answer(r.ID, false, "not now")
	}()
	err := answerErr(a.ask(context.Background(), c, AgentRequest{Kind: RequestCommand, Command: "ls"}))
	if err == nil || err.Error() != "declined by user: not now" {
		t.Fatalf("err = %v", err)
	}
	if len(a.Pending()) != 0 {
		t.Fatal("request still pending")
	}
	if a.Answer("nope", true, "") == nil {
		t.Fatal("answer to unknown request accepted")
	}
}

func TestRequestTimeout(t *testing.T) {
	a, _ := newTestAgent(t)
	a.cfg.ApprovalTimeoutSec = 1 // below the allowed minimum, to keep the test short
	c := newTestClient(a, "agent #1")
	ans := a.ask(context.Background(), c, AgentRequest{Kind: RequestCommand})
	if ans.outcome != OutcomeTimeout || answerErr(ans).Error() != "approval timed out" {
		t.Fatalf("answer = %+v", ans)
	}
}

func TestRequestLimitAndRemoval(t *testing.T) {
	a, ev := newTestAgent(t)
	c := newTestClient(a, "agent #1")
	results := make(chan requestAnswer, maxOpenRequests)
	for i := 0; i < maxOpenRequests; i++ {
		go func() { results <- a.ask(c.ctx, c, AgentRequest{Kind: RequestCommand}) }()
		<-ev.requests
	}
	// The sixth is declined at once, without a card.
	if ans := a.ask(c.ctx, c, AgentRequest{Kind: RequestCommand}); ans.outcome != OutcomeDeclined {
		t.Fatalf("sixth request = %+v", ans)
	}
	// Another client is not affected by the first one's limit.
	other := newTestClient(a, "agent #2")
	go func() { r := <-ev.requests; a.Answer(r.ID, true, "") }()
	if ans := a.ask(other.ctx, other, AgentRequest{Kind: RequestCommand}); ans.outcome != OutcomeAllowed {
		t.Fatalf("other client = %+v", ans)
	}

	if err := a.DisconnectClient(c.id); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < maxOpenRequests; i++ {
		if ans := <-results; ans.outcome != OutcomeRemoved {
			t.Fatalf("after disconnect = %+v", ans)
		}
	}
	if st := a.State(); st.Pending != 0 || len(st.Clients) != 1 {
		t.Fatalf("state = %+v", st)
	}
}

func TestActivityRecorded(t *testing.T) {
	a, _ := newTestAgent(t)
	a.record(AgentActivity{Tool: "one", ExitCode: -1})
	a.record(AgentActivity{Tool: "two", ExitCode: -1})
	if got := a.Activity(); len(got) != 2 || got[0].Tool != "two" {
		t.Fatalf("Activity() = %+v", got)
	}
	data, err := os.ReadFile(a.activityPath())
	if err != nil || strings.Count(string(data), "\n") != 2 {
		t.Fatalf("log file = %q, %v", data, err)
	}
}

// TestMCPSession runs a real MCP client against one served connection: approval of the client,
// list_hosts, the identical answer for off and unknown hosts, and parameter checks.
func TestMCPSession(t *testing.T) {
	a, ev := newTestAgent(t)
	a.hosts = func() ([]store.Host, error) {
		return []store.Host{{Alias: "web", Group: "prod"}, {Alias: "hidden", Group: "prod"}, {Alias: "solo"}}, nil
	}
	a.cfg.FolderLevels = map[string]string{"prod": LevelRead}
	a.cfg.HostLevels = map[string]string{"hidden": LevelOff}

	srv, cli := net.Pipe()
	go a.serve(nil, srv)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	go func() {
		r := <-ev.requests
		if r.Kind != RequestClient || r.ClientName != "test-agent" {
			t.Errorf("first request = %+v", r)
		}
		a.Answer(r.ID, true, "")
	}()
	client := mcp.NewClient(&mcp.Implementation{Name: "test-agent", Version: "1"}, nil)
	cs, err := client.Connect(ctx, &mcp.IOTransport{Reader: cli, Writer: cli}, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer cs.Close()

	text := func(res *mcp.CallToolResult) string {
		var b strings.Builder
		for _, c := range res.Content {
			if tc, ok := c.(*mcp.TextContent); ok {
				b.WriteString(tc.Text)
			}
		}
		return b.String()
	}
	callTool := func(name string, args map[string]any) *mcp.CallToolResult {
		res, err := cs.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		return res
	}

	res := callTool("list_hosts", nil)
	var hosts []hostView
	if err := json.Unmarshal([]byte(text(res)), &hosts); err != nil || len(hosts) != 1 || hosts[0].Alias != "web" || hosts[0].Level != LevelRead {
		t.Fatalf("list_hosts = %s (%v)", text(res), err)
	}
	if st := a.State(); len(st.Clients) != 1 || st.Clients[0].Name != "test-agent #1" {
		t.Fatalf("state = %+v", st)
	}

	off := callTool("disk_usage", map[string]any{"alias": "hidden"})
	missing := callTool("disk_usage", map[string]any{"alias": "nope"})
	if !off.IsError || text(off) != strings.Replace(text(missing), "nope", "hidden", 1) {
		t.Fatalf("off host %q vs unknown host %q", text(off), text(missing))
	}
	bad := callTool("journal", map[string]any{"alias": "web", "unit": "x; reboot"})
	if !bad.IsError || !strings.Contains(text(bad), "invalid unit") {
		t.Fatalf("bad unit = %q", text(bad))
	}
	ro := callTool("run_command", map[string]any{"alias": "web", "command": "reboot", "reason": "x"})
	if !ro.IsError || !strings.Contains(text(ro), "needs access level ask") {
		t.Fatalf("run_command on read = %q", text(ro))
	}
	if acts := a.Activity(); len(acts) != 5 || acts[0].Decision != "error" || acts[0].ClientName != "test-agent #1" {
		t.Fatalf("activity = %+v", acts)
	}
}

func TestDeclinedClientGetsNoTools(t *testing.T) {
	a, ev := newTestAgent(t)
	srv, cli := net.Pipe()
	go a.serve(nil, srv)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	go func() { r := <-ev.requests; a.Answer(r.ID, false, "") }()
	cs, err := mcp.NewClient(&mcp.Implementation{Name: "x", Version: "1"}, nil).Connect(ctx, &mcp.IOTransport{Reader: cli, Writer: cli}, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer cs.Close()
	res, err := cs.CallTool(ctx, &mcp.CallToolParams{Name: "list_hosts"})
	if err == nil && (!res.IsError || !strings.Contains(res.Content[0].(*mcp.TextContent).Text, "declined by user")) {
		t.Fatalf("declined client got %+v", res)
	}
	if st := a.State(); len(st.Clients) != 0 {
		t.Fatalf("declined client listed: %+v", st)
	}
}

func TestListenRefusesWhenTaken(t *testing.T) {
	dir, err := os.MkdirTemp("", "hui")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	sock := filepath.Join(dir, "a.sock")
	first := newAgentService(dir, sock, nil)
	if err := first.listen(); err != nil {
		t.Fatalf("listen: %v", err)
	}
	second := newAgentService(dir, sock, nil)
	if err := second.listen(); err != errSocketTaken {
		t.Fatalf("second listen = %v, want errSocketTaken", err)
	}
	first.teardown()
	if err := second.listen(); err != nil {
		t.Fatalf("listen after the first stopped: %v", err)
	}
	second.teardown()
}

// A failed command's first error line is shown live, but never reaches the log file (AUD-03).
func TestActivitySummaryStaysOutOfFile(t *testing.T) {
	a, _ := newTestAgent(t)
	a.record(AgentActivity{Tool: "run_command", ExitCode: 1, Summary: "sudo: a password is required"})
	if got := a.Activity()[0].Summary; got != "sudo: a password is required" {
		t.Fatalf("summary in memory = %q", got)
	}
	data, err := os.ReadFile(a.activityPath())
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "password") {
		t.Fatalf("summary written to the log file: %s", data)
	}
}

func TestExecSummary(t *testing.T) {
	mk := func(s string) *cappedBuffer {
		b := &cappedBuffer{limit: 1 << 10}
		_, _ = b.Write([]byte(s))
		return b
	}
	r := execResult{exitCode: 1, stderr: mk("\n  sudo: a password is required\nmore"), stdout: mk("out")}
	if got := r.summary(); got != "sudo: a password is required" {
		t.Fatalf("summary = %q", got)
	}
	r = execResult{exitCode: 2, stderr: mk(""), stdout: mk("only stdout\n")}
	if got := r.summary(); got != "only stdout" {
		t.Fatalf("summary = %q", got)
	}
}
