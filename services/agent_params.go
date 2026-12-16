package services

import (
	"errors"
	"fmt"
	"path"
	"regexp"
	"strconv"
	"strings"
)

// Every tool except run_command builds its command here, from parameters that passed these
// checks; agent text reaches the shell only shell-quoted (MCP-21, MCP-22).

var (
	// nameRE is a systemd unit or docker container name. It must not start with "-", so it can't pass as an option.
	nameRE = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.@:-]{0,254}$`)
	// sinceRE is a relative time: a number and s, m, h or d.
	sinceRE = regexp.MustCompile(`^[0-9]{1,6}[smhd]$`)
)

// Line and process counts.
const (
	defaultLines     = 100
	maxLines         = 5000
	defaultProcesses = 15
	maxProcesses     = 200
	maxPathLen       = 4096
)

func checkName(what, s string) error {
	if !nameRE.MatchString(s) {
		return fmt.Errorf("invalid %s %q: letters, digits and _ . @ : - only, not starting with -", what, s)
	}
	return nil
}

func checkSince(s string) error {
	if s != "" && !sinceRE.MatchString(s) {
		return fmt.Errorf("invalid since %q: a number and s, m, h or d, e.g. 30m or 2h", s)
	}
	return nil
}

// checkCount returns n, or def for 0; anything outside 1..max is an error.
func checkCount(what string, n, def, max int) (int, error) {
	if n == 0 {
		return def, nil
	}
	if n < 1 || n > max {
		return 0, fmt.Errorf("invalid %s %d: 1 to %d", what, n, max)
	}
	return n, nil
}

// remotePath turns a path from the agent into a shell word. "~" and "~/..." become "$HOME"
// (shellQuote alone would keep the tilde literal); every other part is quoted.
func remotePath(p string) (string, error) {
	switch {
	case p == "":
		return "", errors.New("path is empty")
	case len(p) > maxPathLen:
		return "", errors.New("path is too long")
	case strings.ContainsFunc(p, func(r rune) bool { return r < 0x20 || r == 0x7f }):
		return "", errors.New("path contains control characters")
	case p == "~":
		return `"$HOME"`, nil
	case strings.HasPrefix(p, "~/"):
		return `"$HOME"/` + shellQuote(p[2:]), nil
	case strings.HasPrefix(p, "~"):
		return "", errors.New("~user paths are not supported; use the full path")
	}
	return shellQuote(p), nil
}

func cmdHostInfo() string {
	return posixSh(`uname -a; grep '^PRETTY_NAME=' /etc/os-release 2>/dev/null; uptime`)
}

func cmdDiskUsage() string {
	return posixSh(`df -hP`)
}

func cmdMemory() string {
	return posixSh(`free -h 2>/dev/null || cat /proc/meminfo 2>/dev/null || vm_stat`)
}

func cmdPorts() string {
	return posixSh(`ss -tulpn 2>/dev/null || netstat -tulpn 2>/dev/null || netstat -an | grep -i listen`)
}

func cmdDockerPS() string {
	return posixSh(`docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'`)
}

// cmdProcesses lists the top n processes by sortBy ("cpu" or "mem", "" = cpu).
func cmdProcesses(sortBy string, n int) (string, error) {
	key := map[string]string{"": "-pcpu", "cpu": "-pcpu", "mem": "-pmem"}[sortBy]
	if key == "" {
		return "", fmt.Errorf("invalid sort %q: cpu or mem", sortBy)
	}
	n, err := checkCount("n", n, defaultProcesses, maxProcesses)
	if err != nil {
		return "", err
	}
	return posixSh(fmt.Sprintf(`{ ps -eo pid,user,pcpu,pmem,rss,etime,comm --sort=%s 2>/dev/null || ps aux; } | head -n %d`, key, n+1)), nil
}

// cmdJournal reads the system log, optionally for one unit and since a relative time.
func cmdJournal(unit, since string, lines int) (string, error) {
	lines, err := checkCount("lines", lines, defaultLines, maxLines)
	if err != nil {
		return "", err
	}
	cmd := "journalctl --no-pager -o short-iso -n " + strconv.Itoa(lines)
	if unit != "" {
		if err := checkName("unit", unit); err != nil {
			return "", err
		}
		cmd += " -u " + shellQuote(unit)
	}
	if err := checkSince(since); err != nil {
		return "", err
	}
	if since != "" {
		cmd += " --since=-" + since // systemd reads s, m, h and d as such
	}
	return posixSh(cmd), nil
}

// cmdDockerLogs reads a container's logs.
func cmdDockerLogs(container string, lines int, since string) (string, error) {
	if err := checkName("container", container); err != nil {
		return "", err
	}
	lines, err := checkCount("lines", lines, defaultLines, maxLines)
	if err != nil {
		return "", err
	}
	if err := checkSince(since); err != nil {
		return "", err
	}
	cmd := "docker logs --tail " + strconv.Itoa(lines)
	if since != "" {
		cmd += " --since " + dockerSince(since)
	}
	return posixSh(cmd + " -- " + shellQuote(container)), nil
}

// dockerSince turns a checked since into a Go duration, which has no days.
func dockerSince(since string) string {
	if strings.HasSuffix(since, "d") {
		n, _ := strconv.Atoi(strings.TrimSuffix(since, "d"))
		return strconv.Itoa(n*24) + "h"
	}
	return since
}

// cmdListDir lists a directory.
func cmdListDir(p string) (string, error) {
	q, err := remotePath(p)
	if err != nil {
		return "", err
	}
	return posixSh("ls -la -- " + q), nil
}

// cmdResolve prints the absolute path p resolves to (after ~, .. and symlinks), or fails.
func cmdResolve(p string) (string, error) {
	q, err := remotePath(p)
	if err != nil {
		return "", err
	}
	return posixSh(`p=$(readlink -f -- ` + q + ` 2>/dev/null) || p=$(realpath -- ` + q + ` 2>/dev/null) || exit 1; [ -n "$p" ] || exit 1; printf '%s' "$p"`), nil
}

// cmdTail prints the last lines of an already resolved path.
func cmdTail(resolved string, lines int) string {
	return posixSh("tail -n " + strconv.Itoa(lines) + " -- " + shellQuote(resolved))
}

// Built-in sensitive paths (MCP-30). Base name patterns, matched case-insensitively.
var sensitiveBase = []string{
	".env", ".env.*", "*.pem", "*.key", "*.p12", "*.pfx", "id_*", "*.kdbx",
	"*secret*", "*credential*", "*password*", ".netrc", ".pgpass", ".git-credentials",
}

// Built-in sensitive files given by their last path parts, and folders whose whole content is sensitive.
var (
	sensitiveSuffix = []string{"/etc/shadow", "/etc/gshadow", "/.docker/config.json", "/.kube/config", "/.aws/credentials"}
	sensitiveDirs   = []string{"/etc/ssl/private"}
)

// isSensitive reports whether the resolved absolute path p is a built-in sensitive path.
// Public keys and the ssh files that hold no secret are exceptions.
func isSensitive(p string) bool {
	p = path.Clean(p)
	base := strings.ToLower(path.Base(p))
	public := strings.HasSuffix(base, ".pub")
	for _, pat := range sensitiveBase {
		if ok, _ := path.Match(pat, base); ok && !(pat == "id_*" && public) {
			return true
		}
	}
	for _, s := range sensitiveSuffix {
		if p == s || strings.HasSuffix(p, s) {
			return true
		}
	}
	for _, d := range sensitiveDirs {
		if p == d || strings.HasPrefix(p, d+"/") {
			return true
		}
	}
	// Everything inside any .ssh folder (~ is unknown once resolved), except what holds no secret.
	if p == "/.ssh" || strings.HasSuffix(p, "/.ssh") || strings.Contains(p, "/.ssh/") {
		return !(public || base == "known_hosts" || base == "authorized_keys")
	}
	return false
}
