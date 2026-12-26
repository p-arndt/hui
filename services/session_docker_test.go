package services

import (
	"bytes"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/p-arndt/hop/pkg/sshx"
)

const (
	dockerAlias  = "docker-host"
	dockerTestID = "9f2c4b1e7a3d0c5b8e6f1a2d3c4b5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d"
	dockerPerm   = "permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock\n"
	dockerDownLn = "Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?\n"
)

// dockerWebJSON is one inspect line as the template prints it.
const dockerWebJSON = `{"id":"` + dockerTestID + `","name":"/web","image":"nginx:1.27","state":"running","health":"healthy","exitCode":0,"startedAt":"2026-12-01T10:00:00.123456789Z","finishedAt":"0001-01-01T00:00:00Z","ports":{"443/tcp":[{"HostIp":"0.0.0.0","HostPort":"443"}],"80/tcp":null},"project":"shop","service":"web","workingDir":"/srv/shop","configFiles":"docker-compose.yml"}`

// fakeDockerScript stands in for docker on the test server. Each subcommand prints NAME.out, or
// fails with NAME.fail on stderr. Under sudo, a file named sudo-NAME replaces NAME. Without a file
// it prints its arguments, one per line in brackets. Every call is logged to calls.
const fakeDockerScript = `#!/bin/sh
d=$(dirname "$0")
k=$1
w=plain
if [ -n "$HUI_VIA_SUDO" ]; then
  w=sudo
  if [ -e "$d/sudo-$1.out" ] || [ -e "$d/sudo-$1.fail" ]; then k=sudo-$1; fi
fi
echo "$w $*" >> "$d/calls"
if [ -f "$d/$k.fail" ]; then cat "$d/$k.fail" >&2; exit 1; fi
if [ -f "$d/$k.out" ]; then cat "$d/$k.out"; exit 0; fi
for a in "$@"; do printf '[%s]\n' "$a"; done
`

// fakeSudoScript refuses when sudo.fail exists, and otherwise runs its command as sudo would.
const fakeSudoScript = `#!/bin/sh
d=$(dirname "$0")
[ "$1" = -n ] && shift
if [ -f "$d/sudo.fail" ]; then cat "$d/sudo.fail" >&2; exit 1; fi
HUI_VIA_SUDO=1
export HUI_VIA_SUDO
exec "$@"
`

// fakeDockerDir returns a folder with docker, docker-compose and sudo scripts.
func fakeDockerDir(t *testing.T) string {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("needs a POSIX sh and executable scripts")
	}
	dir := t.TempDir()
	writeFiles(t, dir, map[string]string{
		"docker":         fakeDockerScript,
		"docker-compose": fakeDockerScript,
		"sudo":           fakeSudoScript,
	})
	if err := os.Chmod(filepath.Join(dir, "docker"), 0o755); err != nil {
		t.Fatal(err)
	}
	return dir
}

// writeFiles writes files into dir; a nil map writes nothing.
func writeFiles(t *testing.T, dir string, files map[string]string) {
	t.Helper()
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o755); err != nil {
			t.Fatal(err)
		}
	}
}

// fakeServer is a test server whose commands run on this machine with dir first on the PATH, so
// the server's own scripts meet the fake docker.
func fakeServer(t *testing.T, alias, dir string) *testSSH {
	srv := newTestSSH(t, alias)
	srv.Exec = func(cmd string, stdin io.Reader, stdout, stderr io.Writer) uint32 {
		c := exec.Command("sh", "-c", cmd)
		c.Env = append(os.Environ(), "PATH="+dir+string(os.PathListSeparator)+os.Getenv("PATH"))
		c.Stdin, c.Stdout, c.Stderr = stdin, stdout, stderr
		if err := c.Run(); err != nil {
			if exit, ok := err.(*exec.ExitError); ok {
				return uint32(exit.ExitCode())
			}
			return 127
		}
		return 0
	}
	return srv
}

// dockerServer connects a host whose docker is the fake one, with files in place.
func dockerServer(t *testing.T, files map[string]string) (*SessionService, string) {
	t.Helper()
	dir := fakeDockerDir(t)
	writeFiles(t, dir, files)
	s, _, _ := connectTestSession(t, fakeServer(t, dockerAlias, dir))
	return s, dir
}

// runOnServer runs a command the way the server's shell would, with dir first on the PATH.
func runOnServer(t *testing.T, dir, cmd string) string {
	t.Helper()
	c := exec.Command("sh", "-c", cmd)
	c.Env = append(os.Environ(), "PATH="+dir+string(os.PathListSeparator)+os.Getenv("PATH"))
	var stderr bytes.Buffer
	c.Stderr = &stderr
	out, err := c.Output()
	if err != nil {
		t.Fatalf("run %q: %v: %s", cmd, err, stderr.String())
	}
	return string(out)
}

// dockerCalls returns the fake docker's log, one "plain ..." or "sudo ..." line per call.
func dockerCalls(t *testing.T, dir string) []string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, "calls"))
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	return strings.Split(strings.TrimSpace(string(b)), "\n")
}

func TestDockerParseContainers(t *testing.T) {
	at := func(s string) int64 {
		tm, err := time.Parse(time.RFC3339, s)
		if err != nil {
			t.Fatal(err)
		}
		return tm.Unix()
	}
	tests := []struct {
		name string
		line string
		want DockerContainer
	}{
		{
			name: "compose service, healthy, IPv4 and IPv6 ports",
			line: dockerWebJSON,
			want: DockerContainer{
				ID: dockerTestID, Name: "web", Image: "nginx:1.27", State: "running", Health: "healthy",
				StartedAt: at("2026-12-01T10:00:00Z"),
				Ports:     []DockerPort{{HostIP: "0.0.0.0", HostPort: 443, ContainerPort: 443, Protocol: "tcp"}},
				Project:   "shop", Service: "web", WorkingDir: "/srv/shop",
				ConfigFiles: []string{"/srv/shop/docker-compose.yml"}, EnvFiles: []string{},
			},
		},
		{
			name: "exited with a code, no labels, no ports",
			line: `{"id":"abc","name":"/job","image":"alpine","state":"exited","health":"","exitCode":137,"oomKilled":true,"startedAt":"2026-12-01T10:00:00Z","finishedAt":"2026-12-01T10:05:00Z","ports":{},"project":"","service":"","workingDir":"","configFiles":""}`,
			want: DockerContainer{
				ID: "abc", Name: "job", Image: "alpine", State: "exited", ExitCode: 137, OOMKilled: true,
				StartedAt: at("2026-12-01T10:00:00Z"), FinishedAt: at("2026-12-01T10:05:00Z"),
				Ports: []DockerPort{}, ConfigFiles: []string{}, EnvFiles: []string{},
			},
		},
		{
			name: "UDP, IPv6 and a port without a binding; relative files next to the working dir",
			line: `{"id":"def","name":"/dns","image":"coredns","state":"restarting","health":"","exitCode":1,"startedAt":"0001-01-01T00:00:00Z","finishedAt":"0001-01-01T00:00:00Z","ports":{"53/udp":[{"HostIp":"0.0.0.0","HostPort":"5353"}],"443/tcp":[{"HostIp":"::","HostPort":"443"},{"HostIp":"0.0.0.0","HostPort":"443"}],"8080/tcp":null},"project":"dns","service":"dns","workingDir":"/srv/app","configFiles":"compose.yml, /etc/override.yml"}`,
			want: DockerContainer{
				ID: "def", Name: "dns", Image: "coredns", State: "restarting", ExitCode: 1,
				Ports: []DockerPort{
					{HostIP: "0.0.0.0", HostPort: 443, ContainerPort: 443, Protocol: "tcp"},
					{HostIP: "::", HostPort: 443, ContainerPort: 443, Protocol: "tcp"},
					{HostIP: "0.0.0.0", HostPort: 5353, ContainerPort: 53, Protocol: "udp"},
				},
				Project: "dns", Service: "dns", WorkingDir: "/srv/app",
				ConfigFiles: []string{"/srv/app/compose.yml", "/etc/override.yml"}, EnvFiles: []string{},
			},
		},
		{
			name: "unhealthy, from a compose file without a folder label",
			line: `{"id":"ghi","name":"/api","image":"api","state":"running","health":"unhealthy","exitCode":0,"startedAt":"2026-12-01T10:00:00Z","finishedAt":"0001-01-01T00:00:00Z","ports":{"8000/tcp":[{"HostIp":"127.0.0.1","HostPort":"8000"}]},"project":"shop","service":"api","workingDir":"","configFiles":"/srv/shop/compose.yml","envFiles":"/srv/shop/prod.env"}`,
			want: DockerContainer{
				ID: "ghi", Name: "api", Image: "api", State: "running", Health: "unhealthy",
				StartedAt: at("2026-12-01T10:00:00Z"),
				Ports:     []DockerPort{{HostIP: "127.0.0.1", HostPort: 8000, ContainerPort: 8000, Protocol: "tcp"}},
				Project:   "shop", Service: "api", ConfigFiles: []string{"/srv/shop/compose.yml"}, EnvFiles: []string{"/srv/shop/prod.env"},
			},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := dockerContainers([]string{tc.line})
			if len(got) != 1 || !reflect.DeepEqual(got[0], tc.want) {
				t.Errorf("got  %+v\nwant %+v", got, tc.want)
			}
		})
	}
}

func TestDockerParseSkipsGarbage(t *testing.T) {
	got := dockerContainers([]string{"not json", "{broken", "", "{}", `[1,2]`})
	if got == nil || len(got) != 0 {
		t.Errorf("dockerContainers(garbage) = %#v, want an empty non-nil slice", got)
	}
}

func TestDockerParseReply(t *testing.T) {
	tests := []struct {
		name    string
		out     string
		state   DockerState
		sudo    bool
		message string
		now     int64
		seen    bool
		rest    int
	}{
		{name: "ok with sudo", out: "login banner\nstate ok 1\nnow 1700000000\n" + dockerWebJSON + "\n", state: DockerOK, sudo: true, now: 1700000000, seen: true, rest: 2},
		{name: "denied", out: "state denied 1\nmessage sudo: a password is required\n", state: DockerDenied, sudo: true, message: "sudo: a password is required", seen: true},
		{name: "missing", out: "state missing 0\n", state: DockerMissing, seen: true},
		{name: "a state nobody knows is down", out: "state weird 0\n", state: DockerDown, seen: true},
		{name: "no state line", out: "garbage\n"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r, rest := parseDockerReply(tc.out)
			if r.seen != tc.seen || r.state != tc.state || r.sudo != tc.sudo || r.message != tc.message || r.now != tc.now {
				t.Errorf("reply = %+v, want seen %v state %q sudo %v message %q now %d", r, tc.seen, tc.state, tc.sudo, tc.message, tc.now)
			}
			if tc.rest != 0 && len(rest) != tc.rest {
				t.Errorf("rest = %d lines, want %d", len(rest), tc.rest)
			}
		})
	}
}

func TestDockerParseUsage(t *testing.T) {
	line := func(id, cpu, mem string) string {
		return `{"BlockIO":"0B / 0B","CPUPerc":"` + cpu + `","ID":"` + id + `","MemPerc":"2.4%","MemUsage":"` + mem + `","Name":"web","PIDs":"3"}`
	}
	size := func(f, unit float64) int64 { return int64(f * unit) }
	tests := []struct {
		name       string
		line       string
		cpu        float64
		used, limt int64
		ok         bool
	}{
		{"typical", line("abc", "12.34%", "48.2MiB / 1.9GiB"), 12.34, size(48.2, 1<<20), size(1.9, 1<<30), true},
		{"idle", line("abc", "0.00%", "0B / 0B"), 0, 0, 0, true},
		{"decimal and binary units", line("abc", "200.5%", "1.5kB / 2KB"), 200.5, 1500, 2000, true},
		{"binary terabytes", line("abc", "3%", "3KiB / 1TiB"), 3, 3072, 1 << 40, true},
		{"CPU not a number", line("abc", "x%", "1MiB / 1GiB"), 0, 0, 0, false},
		{"negative CPU", line("abc", "-1.0%", "1MiB / 1GiB"), 0, 0, 0, false},
		{"NaN CPU", line("abc", "NaN%", "1MiB / 1GiB"), 0, 0, 0, false},
		{"no separator", line("abc", "1%", "48MiB"), 0, 0, 0, false},
		{"unknown unit", line("abc", "1%", "5XB / 1GB"), 0, 0, 0, false},
		{"no ID", line("", "1%", "1MiB / 1GiB"), 0, 0, 0, false},
		{"not JSON", "CPUPerc 12%", 0, 0, 0, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			u, ok := parseDockerUsage(tc.line)
			if ok != tc.ok {
				t.Fatalf("ok = %v, want %v (%+v)", ok, tc.ok, u)
			}
			if !ok {
				return
			}
			if math.Abs(u.CPU-tc.cpu) > 1e-9 || u.MemUsed != tc.used || u.MemLimit != tc.limt || u.ID != "abc" {
				t.Errorf("got %+v, want cpu %v used %d limit %d", u, tc.cpu, tc.used, tc.limt)
			}
		})
	}
}

func TestDockerInspectTemplateNamesNoSecrets(t *testing.T) {
	for _, s := range []string{dockerInspectTemplate, dockerPrelude + dockerListBody} {
		if strings.Contains(s, ".Config.Env") {
			t.Error("the listing reads the environment variables")
		}
	}
	if strings.Contains(dockerInspectTemplate, "{{json .}}") {
		t.Error("the inspect template prints every field")
	}
}

func TestDockerListing(t *testing.T) {
	tests := []struct {
		name  string
		files map[string]string
		state DockerState
		msg   string
		count int
	}{
		{"running containers", map[string]string{"ps.out": "WARNING: Error loading config file\n" + dockerTestID + "\n", "inspect.out": dockerWebJSON + "\n"}, DockerOK, "", 1},
		{"one vanished since ps", map[string]string{"ps.out": dockerTestID + "\n", "inspect.out": dockerWebJSON + "\nError: No such object: abc\n"}, DockerOK, "", 1},
		{"no containers", map[string]string{"ps.out": ""}, DockerOK, "", 0},
		{"plain attempt refused, sudo answers", map[string]string{
			"ps.fail": dockerPerm, "sudo-ps.out": dockerTestID + "\n", "sudo-inspect.out": dockerWebJSON + "\n",
		}, DockerOK, "", 1},
		{"sudo wants a password", map[string]string{"ps.fail": dockerPerm, "sudo.fail": "sudo: a password is required\n"}, DockerDenied, "a password is required", 0},
		{"daemon is down", map[string]string{"ps.fail": dockerDownLn}, DockerDown, "Is the docker daemon running?", 0},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			s, _ := dockerServer(t, tc.files)
			view, err := s.Docker(dockerAlias)
			if err != nil {
				t.Fatalf("Docker: %v", err)
			}
			if view.State != tc.state || !strings.Contains(view.Message, tc.msg) || view.Containers == nil || len(view.Containers) != tc.count {
				t.Fatalf("Docker = %+v; want state %q, message containing %q, %d containers", view, tc.state, tc.msg, tc.count)
			}
			if tc.state == DockerOK && view.Now == 0 {
				t.Error("Now is 0 although the server's clock was read")
			}
		})
	}
}

func TestDockerListingWithoutDocker(t *testing.T) {
	for _, p := range []string{"/usr/local/bin/docker", "/usr/bin/docker", "/opt/homebrew/bin/docker"} {
		if _, err := os.Stat(p); err == nil {
			t.Skip("docker is installed here, so the script would find it")
		}
	}
	if _, err := exec.LookPath("docker"); err == nil {
		t.Skip("docker is installed here, so the script would find it")
	}
	s, dir := dockerServer(t, nil)
	if err := os.Remove(filepath.Join(dir, "docker")); err != nil {
		t.Fatal(err)
	}
	view, err := s.Docker(dockerAlias)
	if err != nil {
		t.Fatalf("Docker: %v", err)
	}
	if view.State != DockerMissing || view.Containers == nil || len(view.Containers) != 0 {
		t.Errorf("Docker = %+v, want missing with an empty list", view)
	}
}

func TestDockerRemembersSudo(t *testing.T) {
	s, dir := dockerServer(t, map[string]string{
		"ps.fail": dockerPerm, "sudo-ps.out": dockerTestID + "\n", "sudo-inspect.out": dockerWebJSON + "\n",
	})
	for range 2 {
		view, err := s.Docker(dockerAlias)
		if err != nil || view.State != DockerOK || len(view.Containers) != 1 {
			t.Fatalf("Docker = %+v, %v; want one container", view, err)
		}
	}
	plain := 0
	for _, line := range dockerCalls(t, dir) {
		if strings.HasPrefix(line, "plain ") {
			plain++
		}
	}
	if plain != 1 {
		t.Errorf("%d plain docker calls, want 1: only the first listing should try without sudo", plain)
	}
}

func TestDockerStats(t *testing.T) {
	mib := float64(1 << 20)
	stats := `{"BlockIO":"0B / 0B","CPUPerc":"12.34%","Container":"` + dockerTestID + `","ID":"` + dockerTestID + `","MemPerc":"2.4%","MemUsage":"48.2MiB / 1.9GiB","Name":"web","NetIO":"0B / 0B","PIDs":"3"}`
	s, _ := dockerServer(t, map[string]string{"stats.out": stats + "\nnot a line\n"})
	usage, err := s.DockerStats(dockerAlias)
	if err != nil {
		t.Fatalf("DockerStats: %v", err)
	}
	if len(usage) != 1 || usage[0].ID != dockerTestID || usage[0].CPU != 12.34 || usage[0].MemUsed != int64(mib*48.2) {
		t.Errorf("DockerStats = %+v", usage)
	}
}

func TestDockerStatsSaysWhyItFailed(t *testing.T) {
	s, _ := dockerServer(t, map[string]string{"stats.fail": "Error response from daemon: no stats today\n"})
	if _, err := s.DockerStats(dockerAlias); err == nil || !strings.Contains(err.Error(), "no stats today") {
		t.Errorf("DockerStats: error = %v, want docker's last stderr line", err)
	}
}

func TestDockerAction(t *testing.T) {
	s, _ := dockerServer(t, map[string]string{"stop.fail": "Error response from daemon: No such container: web\n"})
	if err := s.DockerAction(dockerAlias, "web", "start"); err != nil {
		t.Fatalf("start: %v", err)
	}
	err := s.DockerAction(dockerAlias, "web", "stop")
	if err == nil || !strings.Contains(err.Error(), "No such container: web") {
		t.Errorf("stop: error = %v, want docker's last stderr line", err)
	}
}

func TestDockerRejectsBadNames(t *testing.T) {
	s := newSessionService(newTestStore(t), func(string, any) {})
	for _, id := range []string{"", "-rm", ".hidden", "a b", "a;b", "a'b", "a/b", "web\n"} {
		if err := s.DockerAction("nohost", id, "stop"); err == nil {
			t.Errorf("DockerAction accepted %q", id)
		}
		if _, err := s.DockerCommand("nohost", "logs", id); err == nil {
			t.Errorf("DockerCommand accepted %q", id)
		}
	}
	if err := s.DockerAction("nohost", "web", "rm"); err == nil {
		t.Error("DockerAction accepted the action rm")
	}
	if _, err := s.DockerCommand("nohost", "exec", "web"); err == nil {
		t.Error("DockerCommand accepted the kind exec")
	}
	for _, id := range []string{"web", "a1.b-c_d", "9f2c4b1e7a3d"} {
		if !dockerName.MatchString(id) {
			t.Errorf("%q was rejected", id)
		}
	}
}

func TestDockerComposeRejects(t *testing.T) {
	s := newSessionService(newTestStore(t), func(string, any) {})
	tests := []struct {
		name string
		kind string
		p    DockerProject
	}{
		{"unknown kind", "down", DockerProject{Name: "shop", WorkingDir: "/srv/shop", ConfigFiles: []string{"/srv/shop/compose.yml"}}},
		{"up without a file", "up", DockerProject{Name: "shop", WorkingDir: "/srv/shop"}},
		{"update without a file", "update", DockerProject{Name: "shop"}},
		{"newline in the name", "stop", DockerProject{Name: "shop\nrm"}},
		{"newline in the folder", "stop", DockerProject{Name: "shop", WorkingDir: "/srv/\nshop"}},
		{"tab in a file", "up", DockerProject{Name: "shop", WorkingDir: "/srv/shop", ConfigFiles: []string{"/srv/shop/a\tb.yml"}}},
		{"relative file without a folder", "logs", DockerProject{Name: "shop", ConfigFiles: []string{"compose.yml"}}},
		{"relative folder", "logs", DockerProject{Name: "shop", WorkingDir: "srv/shop"}},
		{"no name", "logs", DockerProject{}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := s.DockerComposeCommand("nohost", tc.kind, tc.p); err == nil {
				t.Errorf("accepted %+v", tc.p)
			}
		})
	}
}

func TestDockerComposeQuoting(t *testing.T) {
	s, dir := dockerServer(t, nil)
	p := DockerProject{Name: "my app", WorkingDir: "/srv/it's here", ConfigFiles: []string{"compose.yml"}, EnvFiles: []string{"/etc/my app.env"}}
	args := "[compose]\n[-p]\n[my app]\n[--project-directory]\n[/srv/it's here]\n[-f]\n[/srv/it's here/compose.yml]\n[--env-file]\n[/etc/my app.env]\n"
	tests := []struct {
		kind string
		want string
	}{
		{"up", args + "[up]\n[-d]\n"},
		{"logs", args + "[logs]\n[-f]\n[--tail]\n[200]\n"},
		{"stop", args + "[stop]\n"},
		{"update", args + "[pull]\n" + args + "[up]\n[-d]\n"},
	}
	for _, tc := range tests {
		t.Run(tc.kind, func(t *testing.T) {
			cmd, err := s.DockerComposeCommand(dockerAlias, tc.kind, p)
			if err != nil {
				t.Fatalf("DockerComposeCommand: %v", err)
			}
			if got := runOnServer(t, dir, cmd); got != tc.want {
				t.Errorf("ran\n%s\nwant\n%s", got, tc.want)
			}
		})
	}
}

func TestDockerComposeFallsBackToDockerCompose(t *testing.T) {
	s, dir := dockerServer(t, map[string]string{"compose.fail": "docker: 'compose' is not a docker command.\n"})
	cmd, err := s.DockerComposeCommand(dockerAlias, "up", DockerProject{Name: "shop", WorkingDir: "/srv/shop", ConfigFiles: []string{"compose.yml"}})
	if err != nil {
		t.Fatal(err)
	}
	want := "[-p]\n[shop]\n[--project-directory]\n[/srv/shop]\n[-f]\n[/srv/shop/compose.yml]\n[up]\n[-d]\n"
	if got := runOnServer(t, dir, cmd); got != want {
		t.Errorf("ran\n%s\nwant\n%s", got, want)
	}
}

func TestDockerCommandRuns(t *testing.T) {
	s, dir := dockerServer(t, nil)
	cmd, err := s.DockerCommand(dockerAlias, "logs", "web")
	if err != nil {
		t.Fatal(err)
	}
	if got, want := runOnServer(t, dir, cmd), "[logs]\n[-f]\n[--tail]\n[1000]\n[web]\n"; got != want {
		t.Errorf("logs ran\n%s\nwant\n%s", got, want)
	}
	shell, err := s.DockerCommand(dockerAlias, "shell", "web")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(shell, "exec -it") || !strings.Contains(shell, "command -v bash") {
		t.Errorf("shell command %q does not open bash or sh", shell)
	}
}

func TestDockerCommandSudoFromProbe(t *testing.T) {
	s, dir := dockerServer(t, map[string]string{
		"ps.fail": dockerPerm, "sudo-ps.out": dockerTestID + "\n",
	})
	cmd, err := s.DockerCommand(dockerAlias, "logs", "web")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(cmd, "sudo") {
		t.Errorf("command %q does not use sudo", cmd)
	}
	if got, want := runOnServer(t, dir, cmd), "[logs]\n[-f]\n[--tail]\n[1000]\n[web]\n"; got != want {
		t.Errorf("logs ran\n%s\nwant\n%s", got, want)
	}
}

func TestDockerBusyPerConnection(t *testing.T) {
	client := &sshx.Client{}
	release, err := dockerBegin(client, "list")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := dockerBegin(client, "list"); err == nil {
		t.Error("a second listing started while the first runs")
	}
	if _, err := dockerBegin(client, "stats"); err != nil {
		t.Errorf("a stats read was refused beside a listing: %v", err)
	}
	release()
	if _, err := dockerBegin(client, "list"); err != nil {
		t.Errorf("listing refused after the first ended: %v", err)
	}
}

func TestDockerListingReportsATemplateDockerRejects(t *testing.T) {
	s, _ := dockerServer(t, map[string]string{
		"ps.out":      dockerTestID + "\n",
		"inspect.out": "template parsing error: template: :1:123: map has no entry for key \"Health\"\n",
	})
	if view, err := s.Docker(dockerAlias); err == nil {
		t.Errorf("Docker = %+v, want an error instead of an empty list", view)
	}
}
