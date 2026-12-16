package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Tool parameters. Fields without omitempty are required in the schema the client sees.

type noArgs struct {
	Reason string `json:"reason,omitempty" jsonschema:"why you need this"`
}

type hostArgs struct {
	Alias  string `json:"alias" jsonschema:"host alias, from list_hosts"`
	Reason string `json:"reason,omitempty" jsonschema:"why you need this, shown to the user"`
}

type processesArgs struct {
	Alias  string `json:"alias" jsonschema:"host alias, from list_hosts"`
	Reason string `json:"reason,omitempty" jsonschema:"why you need this, shown to the user"`
	Sort   string `json:"sort,omitempty" jsonschema:"cpu (default) or mem"`
	N      int    `json:"n,omitempty" jsonschema:"number of processes, 1 to 200, default 15"`
}

type journalArgs struct {
	Alias  string `json:"alias" jsonschema:"host alias, from list_hosts"`
	Reason string `json:"reason,omitempty" jsonschema:"why you need this, shown to the user"`
	Unit   string `json:"unit,omitempty" jsonschema:"systemd unit, e.g. nginx.service"`
	Since  string `json:"since,omitempty" jsonschema:"only entries newer than this, e.g. 30m, 2h, 1d"`
	Lines  int    `json:"lines,omitempty" jsonschema:"number of lines, 1 to 5000, default 100"`
}

type dockerLogsArgs struct {
	Alias     string `json:"alias" jsonschema:"host alias, from list_hosts"`
	Reason    string `json:"reason,omitempty" jsonschema:"why you need this, shown to the user"`
	Container string `json:"container" jsonschema:"container name or id"`
	Lines     int    `json:"lines,omitempty" jsonschema:"number of lines, 1 to 5000, default 100"`
	Since     string `json:"since,omitempty" jsonschema:"only entries newer than this, e.g. 30m, 2h, 1d"`
}

type pathArgs struct {
	Alias  string `json:"alias" jsonschema:"host alias, from list_hosts"`
	Reason string `json:"reason,omitempty" jsonschema:"why you need this, shown to the user"`
	Path   string `json:"path" jsonschema:"absolute path, or relative to the home folder; ~ and ~/ work"`
}

type tailArgs struct {
	Alias  string `json:"alias" jsonschema:"host alias, from list_hosts"`
	Reason string `json:"reason,omitempty" jsonschema:"why you need this, shown to the user"`
	Path   string `json:"path" jsonschema:"absolute path, or relative to the home folder; ~ and ~/ work"`
	Lines  int    `json:"lines,omitempty" jsonschema:"number of lines, 1 to 5000, default 100"`
}

type commandArgs struct {
	Alias   string `json:"alias" jsonschema:"host alias, from list_hosts"`
	Command string `json:"command" jsonschema:"the shell command; the user sees it in full and must allow it"`
	Reason  string `json:"reason" jsonschema:"why you need to run it, shown to the user"`
}

// hostView is one host in list_hosts. Never the address, user or keys.
type hostView struct {
	Alias     string `json:"alias"`
	Folder    string `json:"folder,omitempty"`
	Level     string `json:"level"`
	Connected bool   `json:"connected"`
}

// toolCall is one running tool call, from the level check to its activity record.
type toolCall struct {
	ctx      context.Context
	client   *agentClient
	tool     string
	alias    string
	reason   string
	decision string // "auto" until a request is answered
	exitCode int
	outBytes int
	summary  string // first line of the output of a failed command, see AgentActivity.Summary
}

// addTool registers a tool whose handler gets the decoded parameters.
func addTool[In any](s *mcp.Server, name, desc string, h func(context.Context, In) (*mcp.CallToolResult, any, error)) {
	mcp.AddTool(s, &mcp.Tool{Name: name, Description: desc}, func(ctx context.Context, _ *mcp.CallToolRequest, in In) (*mcp.CallToolResult, any, error) {
		return h(ctx, in)
	})
}

// addTools registers the tools of the spike (MCP-20, a subset) for client c.
func (a *AgentService) addTools(s *mcp.Server, c *agentClient) {
	addTool(s, "list_hosts", "Hosts you may use: alias, folder, access level (read: look only; ask: may also request commands), connected or not.",
		func(ctx context.Context, _ noArgs) (*mcp.CallToolResult, any, error) {
			return a.call(ctx, c, "list_hosts", "", "", "", "", func(tc *toolCall) (string, error) { return a.listHosts() })
		})

	fixed := []struct{ name, desc, cmd string }{
		{"host_info", "OS, kernel, uptime and load of a host.", cmdHostInfo()},
		{"disk_usage", "Usage per file system (df).", cmdDiskUsage()},
		{"memory", "RAM and swap usage.", cmdMemory()},
		{"ports", "Listening TCP and UDP ports, with the process where visible.", cmdPorts()},
		{"docker_ps", "All docker containers with image, state and ports.", cmdDockerPS()},
	}
	for _, f := range fixed {
		addTool(s, f.name, f.desc, func(ctx context.Context, in hostArgs) (*mcp.CallToolResult, any, error) {
			return a.call(ctx, c, f.name, in.Alias, in.Reason, "", LevelRead, func(tc *toolCall) (string, error) {
				return a.runBuilt(tc, f.cmd, nil)
			})
		})
	}

	addTool(s, "processes", "Top processes by CPU or memory.",
		func(ctx context.Context, in processesArgs) (*mcp.CallToolResult, any, error) {
			detail := fmt.Sprintf("sort=%s n=%d", in.Sort, in.N)
			return a.call(ctx, c, "processes", in.Alias, in.Reason, detail, LevelRead, func(tc *toolCall) (string, error) {
				cmd, err := cmdProcesses(in.Sort, in.N)
				return a.runBuilt(tc, cmd, err)
			})
		})
	addTool(s, "journal", "System log (journalctl), optionally for one unit and a time range.",
		func(ctx context.Context, in journalArgs) (*mcp.CallToolResult, any, error) {
			detail := fmt.Sprintf("unit=%s since=%s lines=%d", in.Unit, in.Since, in.Lines)
			return a.call(ctx, c, "journal", in.Alias, in.Reason, detail, LevelRead, func(tc *toolCall) (string, error) {
				cmd, err := cmdJournal(in.Unit, in.Since, in.Lines)
				return a.runBuilt(tc, cmd, err)
			})
		})
	addTool(s, "docker_logs", "Logs of a docker container.",
		func(ctx context.Context, in dockerLogsArgs) (*mcp.CallToolResult, any, error) {
			detail := fmt.Sprintf("container=%s since=%s lines=%d", in.Container, in.Since, in.Lines)
			return a.call(ctx, c, "docker_logs", in.Alias, in.Reason, detail, LevelRead, func(tc *toolCall) (string, error) {
				cmd, err := cmdDockerLogs(in.Container, in.Lines, in.Since)
				return a.runBuilt(tc, cmd, err)
			})
		})
	addTool(s, "list_dir", "Entries of a directory (ls -la).",
		func(ctx context.Context, in pathArgs) (*mcp.CallToolResult, any, error) {
			return a.call(ctx, c, "list_dir", in.Alias, in.Reason, in.Path, LevelRead, func(tc *toolCall) (string, error) {
				cmd, err := cmdListDir(in.Path)
				return a.runBuilt(tc, cmd, err)
			})
		})
	addTool(s, "read_file", "Content of a text file, up to 1 MB. Sensitive files (keys, .env, secrets) need the user's approval.",
		func(ctx context.Context, in pathArgs) (*mcp.CallToolResult, any, error) {
			return a.call(ctx, c, "read_file", in.Alias, in.Reason, in.Path, LevelRead, func(tc *toolCall) (string, error) {
				return a.readFile(tc, in.Path)
			})
		})
	addTool(s, "tail_file", "Last lines of a file. Sensitive files (keys, .env, secrets) need the user's approval.",
		func(ctx context.Context, in tailArgs) (*mcp.CallToolResult, any, error) {
			detail := fmt.Sprintf("%s lines=%d", in.Path, in.Lines)
			return a.call(ctx, c, "tail_file", in.Alias, in.Reason, detail, LevelRead, func(tc *toolCall) (string, error) {
				return a.tailFile(tc, in.Path, in.Lines)
			})
		})
	addTool(s, "run_command", "Run a shell command. Needs access level ask, and the user must allow every single run. No terminal and no input: interactive programs and sudo with a password fail. 60 s and 64 KB output per stream.",
		func(ctx context.Context, in commandArgs) (*mcp.CallToolResult, any, error) {
			return a.call(ctx, c, "run_command", in.Alias, in.Reason, in.Command, LevelAsk, func(tc *toolCall) (string, error) {
				return a.runCommand(tc, in.Command)
			})
		})
}

// errUnknownHost is the answer for a host at "off" and for one that does not exist (ROLE-03).
func errUnknownHost(alias string) error {
	return fmt.Errorf("unknown host %q", alias)
}

// call runs fn as tool on alias for c: it waits until the client is allowed, checks the host's
// level (read fresh every call, ROLE-12), marks the host active and used, and records the call.
// alias "" is for tools without a host (list_hosts).
func (a *AgentService) call(ctx context.Context, c *agentClient, tool, alias, reason, detail, minLevel string, fn func(*toolCall) (string, error)) (*mcp.CallToolResult, any, error) {
	if err := c.waitAllowed(ctx); err != nil {
		return nil, nil, err
	}
	// Disconnecting the client or the kill switch aborts the call, whatever the SDK does.
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	stopLink := context.AfterFunc(c.ctx, cancel)
	defer stopLink()

	tc := &toolCall{ctx: ctx, client: c, tool: tool, alias: alias, reason: reason, decision: "auto", exitCode: -1}
	start := time.Now()
	text, err := a.callOnHost(tc, minLevel, fn)
	a.record(a.activityFor(tc, detail, start, err))
	if err != nil {
		return nil, nil, err
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}}, nil, nil
}

// callOnHost checks the level and runs fn with the host marked active.
func (a *AgentService) callOnHost(tc *toolCall, minLevel string, fn func(*toolCall) (string, error)) (string, error) {
	if minLevel == "" {
		return fn(tc) // list_hosts: no host
	}
	level, err := a.levelOf(tc.alias)
	if err != nil {
		return "", err
	}
	if level == LevelOff {
		return "", errUnknownHost(tc.alias)
	}
	if !atLeast(level, minLevel) {
		return "", fmt.Errorf("%s needs access level %s on %q, it has %s; the user can change that in hui", tc.tool, minLevel, tc.alias, level)
	}
	a.markActive(tc.client, tc.alias, 1)
	defer a.markActive(tc.client, tc.alias, -1)
	return fn(tc)
}

// activityFor builds the record of a finished call (AUD-01, AUD-02); never with output.
func (a *AgentService) activityFor(tc *toolCall, detail string, start time.Time, err error) AgentActivity {
	a.mu.Lock()
	name := tc.client.name
	a.mu.Unlock()
	e := AgentActivity{
		Time:        start.UnixMilli(),
		ClientName:  name,
		Alias:       tc.alias,
		Tool:        tc.tool,
		Detail:      shorten(detail, 500),
		Decision:    tc.decision,
		ExitCode:    tc.exitCode,
		DurationMs:  time.Since(start).Milliseconds(),
		OutputBytes: tc.outBytes,
		Summary:     tc.summary,
	}
	if err != nil {
		e.Error = err.Error()
		if e.Decision == "auto" || e.Decision == OutcomeAllowed {
			e.Decision = "error"
			if tc.ctx.Err() != nil {
				e.Decision = "aborted"
			}
		}
	}
	return e
}

// timedOutDecision marks a call whose command hit the time limit as aborted in the activity
// log; an approval it went through stays visible as the decision.
func timedOutDecision(d string) string {
	if d == "auto" {
		return "aborted"
	}
	return d
}

func shorten(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}

// markActive counts a tool call on alias in or out, and marks alias used by c.
func (a *AgentService) markActive(c *agentClient, alias string, delta int) {
	a.mu.Lock()
	a.active[alias] += delta
	if a.active[alias] <= 0 {
		delete(a.active, alias)
	}
	c.used[alias] = true
	a.mu.Unlock()
	a.emitState()
}

// levelOf is the effective level of alias; a host that does not exist is off.
func (a *AgentService) levelOf(alias string) (string, error) {
	hosts, err := a.hosts()
	if err != nil {
		return "", err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, h := range hosts {
		if h.Alias == alias {
			return effectiveLevel(a.cfg, h.Alias, h.Group), nil
		}
	}
	return LevelOff, nil
}

// listHosts is list_hosts: every host not at "off" (MCP-10).
func (a *AgentService) listHosts() (string, error) {
	hosts, err := a.hosts()
	if err != nil {
		return "", err
	}
	a.mu.Lock()
	out := []hostView{}
	for _, h := range hosts {
		if l := effectiveLevel(a.cfg, h.Alias, h.Group); l != LevelOff {
			out = append(out, hostView{Alias: h.Alias, Folder: h.Group, Level: l})
		}
	}
	a.mu.Unlock()
	for i := range out {
		out[i].Connected = a.status(out[i].Alias) == StatusConnected
	}
	data, err := json.MarshalIndent(out, "", "  ")
	return string(data), err
}

// request asks the user about an action of tc and remembers the answer as the call's decision.
func (a *AgentService) request(tc *toolCall, req AgentRequest) error {
	req.Tool = tc.tool
	req.Alias = tc.alias
	req.Reason = tc.reason
	ans := a.ask(tc.ctx, tc.client, req)
	tc.decision = ans.outcome
	return answerErr(ans)
}

// ensureConnected connects tc's host after the user allowed it (MCP-13). Sign-in prompts and
// host key checks go to the UI as for any connect.
func (a *AgentService) ensureConnected(tc *toolCall) error {
	switch a.status(tc.alias) {
	case StatusConnected:
		return nil
	case StatusConnecting:
		// The user is connecting it right now; no need to ask.
		return a.waitConnected(tc)
	}
	if err := a.request(tc, AgentRequest{Kind: RequestConnect}); err != nil {
		return err
	}
	if a.status(tc.alias) == StatusConnected {
		return nil
	}
	type dialed struct {
		res ConnectResult
		err error
	}
	ch := make(chan dialed, 1)
	go func() {
		r, err := a.connect(tc.alias)
		ch <- dialed{r, err}
	}()
	var d dialed
	select {
	case d = <-ch:
	case <-tc.ctx.Done():
		return tc.ctx.Err()
	}
	switch {
	case d.err != nil && strings.Contains(d.err.Error(), "already connecting"):
		return a.waitConnected(tc)
	case d.err != nil:
		// The error itself may name the address, user or key file (MCP-11); the UI shows it.
		return fmt.Errorf("connect to %s failed; the user sees why in hui", tc.alias)
	case d.res.Kind == "hostkey":
		return fmt.Errorf("unknown host key: connect to %s once in hui and trust it", tc.alias)
	}
	return nil
}

// waitConnected waits for a connect that someone else started.
func (a *AgentService) waitConnected(tc *toolCall) error {
	deadline := time.Now().Add(a.approvalTimeout())
	for time.Now().Before(deadline) {
		switch a.status(tc.alias) {
		case StatusConnected:
			return nil
		case StatusConnecting:
		default:
			return fmt.Errorf("connect %s failed or was canceled", tc.alias)
		}
		select {
		case <-time.After(200 * time.Millisecond):
		case <-tc.ctx.Done():
			return tc.ctx.Err()
		}
	}
	return fmt.Errorf("connect %s: still not connected", tc.alias)
}

// exec runs cmd on tc's host with the agent limits and notes exit code and size.
func (a *AgentService) exec(tc *toolCall, cmd string) (execResult, error) {
	res, err := a.run(tc.ctx, tc.alias, cmd, agentCmdTimeout, agentOutputLimit)
	if err != nil {
		return res, err
	}
	tc.exitCode = res.exitCode
	tc.outBytes = res.outputBytes()
	if res.exitCode != 0 || res.timedOut {
		tc.summary = res.summary()
	}
	if res.timedOut {
		tc.decision = timedOutDecision(tc.decision)
	}
	return res, nil
}

// runBuilt runs a command built from checked parameters; buildErr rejects the call before
// anything connects or runs (MCP-22).
func (a *AgentService) runBuilt(tc *toolCall, cmd string, buildErr error) (string, error) {
	if buildErr != nil {
		return "", buildErr
	}
	if err := a.ensureConnected(tc); err != nil {
		return "", err
	}
	res, err := a.exec(tc, cmd)
	if err != nil {
		return "", err
	}
	return res.format(), nil
}

// runCommand is run_command: always with the user's approval of the exact command.
func (a *AgentService) runCommand(tc *toolCall, command string) (string, error) {
	if strings.TrimSpace(command) == "" {
		return "", errors.New("command is empty")
	}
	if err := a.ensureConnected(tc); err != nil {
		return "", err
	}
	if err := a.request(tc, AgentRequest{Kind: RequestCommand, Command: command}); err != nil {
		return "", err
	}
	res, err := a.exec(tc, command)
	if err != nil {
		return "", err
	}
	return res.format(), nil
}

// resolveForRead resolves path and asks the user if it is sensitive (ROLE-10, on every level).
func (a *AgentService) resolveForRead(tc *toolCall, p string) (string, error) {
	if _, err := remotePath(p); err != nil {
		return "", err
	}
	if err := a.ensureConnected(tc); err != nil {
		return "", err
	}
	resolved, err := a.resolve(tc.ctx, tc.alias, p)
	if err != nil {
		return "", err
	}
	if isSensitive(resolved) {
		if err := a.request(tc, AgentRequest{Kind: RequestSensitive, Path: resolved}); err != nil {
			return "", err
		}
	}
	return resolved, nil
}

// readFile is read_file.
func (a *AgentService) readFile(tc *toolCall, p string) (string, error) {
	resolved, err := a.resolveForRead(tc, p)
	if err != nil {
		return "", err
	}
	data, err := a.readText(tc.alias, resolved, agentReadMax)
	if err != nil {
		return "", err
	}
	tc.outBytes = len(data)
	return fmt.Sprintf("path: %s\nsize: %d bytes\n---\n%s", resolved, len(data), data), nil
}

// tailFile is tail_file.
func (a *AgentService) tailFile(tc *toolCall, p string, lines int) (string, error) {
	lines, err := checkCount("lines", lines, defaultLines, maxLines)
	if err != nil {
		return "", err
	}
	resolved, err := a.resolveForRead(tc, p)
	if err != nil {
		return "", err
	}
	res, err := a.exec(tc, cmdTail(resolved, lines))
	if err != nil {
		return "", err
	}
	return "path: " + resolved + "\n" + res.format(), nil
}
