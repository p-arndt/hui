package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/p-arndt/hop/pkg/sshx"
)

// DockerState says whether a host's Docker can be used.
type DockerState string

const (
	DockerOK DockerState = "ok"
	// DockerMissing: there is no docker command on the host.
	DockerMissing DockerState = "missing"
	// DockerDenied: the login may not talk to the daemon, and sudo wants a password or refuses.
	DockerDenied DockerState = "denied"
	// DockerDown: the command is there, the daemon does not answer.
	DockerDown DockerState = "down"
)

// DockerView is what a host's Docker runs. Containers is never nil.
type DockerView struct {
	State DockerState `json:"state"`
	// Message is docker's own words when State is not "ok".
	Message string `json:"message"`
	// Now is the server's clock in Unix seconds, for the times below.
	Now        int64             `json:"now"`
	Containers []DockerContainer `json:"containers"`
}

// DockerContainer is one container, running or not.
type DockerContainer struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Image string `json:"image"`
	// State is docker's: "running", "exited", "paused", "restarting", "created", "removing" or "dead".
	State string `json:"state"`
	// Health is "healthy", "unhealthy", "starting" or "" without a health check.
	Health   string `json:"health"`
	ExitCode int    `json:"exitCode"`
	// OOMKilled says that the kernel killed a process of it for lack of memory.
	OOMKilled bool `json:"oomKilled"`
	// StartedAt and FinishedAt are Unix seconds, 0 when it never did.
	StartedAt  int64        `json:"startedAt"`
	FinishedAt int64        `json:"finishedAt"`
	Ports      []DockerPort `json:"ports"`
	// Project and what follows are Compose's labels, empty for a container started on its own.
	Project     string   `json:"project"`
	Service     string   `json:"service"`
	WorkingDir  string   `json:"workingDir"`
	ConfigFiles []string `json:"configFiles"`
	// EnvFiles were given to Compose with --env-file; without them it would fill in other values.
	EnvFiles []string `json:"envFiles"`
}

// DockerPort is a container port published on the host.
type DockerPort struct {
	HostIP        string `json:"hostIp"`
	HostPort      int    `json:"hostPort"`
	ContainerPort int    `json:"containerPort"`
	Protocol      string `json:"protocol"` // "tcp" | "udp" | "sctp"
}

// DockerUsage is what a running container uses right now.
type DockerUsage struct {
	ID string `json:"id"`
	// CPU is in percent of one core, as docker counts it: 200 is two full cores.
	CPU      float64 `json:"cpu"`
	MemUsed  int64   `json:"memUsed"`
	MemLimit int64   `json:"memLimit"`
}

// DockerProject names a Compose project for DockerComposeCommand.
type DockerProject struct {
	Name        string   `json:"name"`
	WorkingDir  string   `json:"workingDir"`
	ConfigFiles []string `json:"configFiles"`
	EnvFiles    []string `json:"envFiles"`
}

const (
	dockerListTimeout  = 15 * time.Second
	dockerStatsTimeout = 15 * time.Second
	dockerProbeTimeout = 15 * time.Second
	// dockerActionTimeout is long because stop waits for the container to exit.
	dockerActionTimeout = 90 * time.Second
)

// dockerName is what docker takes as a container name or ID. Nothing else reaches a command line.
var dockerName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]*$`)

// dockerEnv starts every command for docker. The C locale keeps the messages the checks below read
// in English; the PATH extension is for non-interactive logins, which often lack these folders.
const dockerEnv = "LC_ALL=C; export LC_ALL\n" +
	"PATH=\"$PATH:/usr/local/bin:/usr/bin:/snap/bin\"; export PATH\n"

// dockerPrelude finds docker, settles whether sudo is needed and leaves the way to run docker in
// hui_run. It prints a "state" line and stops there when docker does not answer. $1 is "sudo" when
// this connection needed sudo before, which skips the plain attempt.
const dockerPrelude = dockerEnv + `hui_d=$(command -v docker 2>/dev/null) || { printf 'state missing 0\n'; exit 0; }
hui_s=0
[ "$1" = sudo ] && hui_s=1
hui_run() {
  if [ "$hui_s" = 1 ]; then sudo -n "$hui_d" "$@"; else "$hui_d" "$@"; fi
}
hui_out=$(hui_run ps -aq --no-trunc 2>&1); hui_rc=$?
if [ "$hui_rc" -ne 0 ] && [ "$hui_s" = 0 ]; then
  case $hui_out in
    *"ermission denied"*)
      if command -v sudo >/dev/null 2>&1; then
        hui_s=1
        hui_out=$(hui_run ps -aq --no-trunc 2>&1); hui_rc=$?
      fi ;;
  esac
fi
if [ "$hui_rc" -ne 0 ]; then
  case $hui_out in
    *"sudo:"*|*"ermission denied"*) hui_st=denied ;;
    *) hui_st=down ;;
  esac
  printf 'state %s %s\n' "$hui_st" "$hui_s"
  printf 'message %s\n' "$(printf '%s\n' "$hui_out" | tail -n 1)"
  exit 0
fi
printf 'state ok %s\n' "$hui_s"
`

// dockerInspectTemplate prints one JSON object per container with only the fields hui shows. It
// never asks for the environment: those variables hold secrets. What a container can lack is read
// with index, since a plain .Health or .Labels fails the whole line on newer versions of docker.
const dockerInspectTemplate = `{"id":{{json .Id}},"name":{{json .Name}},"image":{{json .Config.Image}},` +
	`"state":{{json .State.Status}},` +
	`"health":{{with index .State "Health"}}{{json .Status}}{{else}}""{{end}},` +
	`"exitCode":{{json .State.ExitCode}},"oomKilled":{{json .State.OOMKilled}},"startedAt":{{json .State.StartedAt}},` +
	`"finishedAt":{{json .State.FinishedAt}},"ports":{{json (index .NetworkSettings "Ports")}}` +
	`{{with index .Config "Labels"}},` +
	`"project":{{json (index . "com.docker.compose.project")}},` +
	`"service":{{json (index . "com.docker.compose.service")}},` +
	`"workingDir":{{json (index . "com.docker.compose.project.working_dir")}},` +
	`"configFiles":{{json (index . "com.docker.compose.project.config_files")}},` +
	`"envFiles":{{json (index . "com.docker.compose.project.environment_file")}}{{end}}}`

// dockerListBody follows the prelude: the server's clock, then the inspect lines. The ids are picked
// out of hui_out because docker's warnings are in it too. Errors are dropped
// because inspect fails when a container vanished since ps, and still prints the others.
const dockerListBody = `printf 'now %s\n' "$(date +%s 2>/dev/null || echo 0)"
hui_out=$(printf '%s\n' "$hui_out" | grep -E '^[0-9a-f]{12,64}$')
if [ -n "$hui_out" ]; then
  hui_run inspect --format '` + dockerInspectTemplate + `' $hui_out 2>&1 || true
fi
`

// dockerShell is the inside of "docker exec" for a shell: bash when the image has it.
const dockerShell = `if command -v bash >/dev/null 2>&1; then exec bash; else exec sh; fi`

// dockerComposeKinds are what each Compose command does, after the docker compose arguments.
var dockerComposeKinds = map[string]string{
	"logs":    `"$@" logs -f --tail 200`,
	"feed":    `"$@" logs -f -t --tail 500`,
	"restart": `"$@" restart`,
	"update":  `"$@" pull && "$@" up -d`,
	"up":      `"$@" up -d`,
	"stop":    `"$@" stop`,
}

// dockerConn is what one connection remembers about docker. known is false until a command has
// told whether sudo is needed, and after one that was refused.
type dockerConn struct {
	sudo  bool
	known bool
	busy  map[string]bool
}

// dockerConns is keyed by the SSH client, so a reconnect starts from scratch. Each entry goes when
// its client is lost.
var dockerConns = struct {
	sync.Mutex
	byClient map[*sshx.Client]*dockerConn
}{byClient: map[*sshx.Client]*dockerConn{}}

// dockerConnLocked returns client's entry, creating it. The caller holds dockerConns.
func dockerConnLocked(client *sshx.Client) *dockerConn {
	c := dockerConns.byClient[client]
	if c == nil {
		c = &dockerConn{busy: map[string]bool{}}
		dockerConns.byClient[client] = c
		go func() {
			<-client.Lost()
			dockerConns.Lock()
			delete(dockerConns.byClient, client)
			dockerConns.Unlock()
		}()
	}
	return c
}

// dockerBegin claims kind ("list" or "stats") on client until the returned func is called. A hung
// server must not collect requests, so a second one meanwhile is refused.
func dockerBegin(client *sshx.Client, kind string) (func(), error) {
	dockerConns.Lock()
	defer dockerConns.Unlock()
	c := dockerConnLocked(client)
	if c.busy[kind] {
		return nil, errors.New("docker has not answered the last request yet")
	}
	c.busy[kind] = true
	return func() {
		dockerConns.Lock()
		defer dockerConns.Unlock()
		c.busy[kind] = false
	}, nil
}

// dockerSudo returns what client's connection knows about sudo.
func dockerSudo(client *sshx.Client) (sudo, known bool) {
	dockerConns.Lock()
	defer dockerConns.Unlock()
	c := dockerConnLocked(client)
	return c.sudo, c.known
}

// dockerRemember keeps what a command learned about sudo. Only a reply that reached the daemon
// counts; a refusal is forgotten so the next command asks again.
func dockerRemember(client *sshx.Client, r dockerReply) {
	if !r.seen {
		return
	}
	dockerConns.Lock()
	defer dockerConns.Unlock()
	c := dockerConnLocked(client)
	switch r.state {
	case DockerOK, DockerDown:
		c.sudo, c.known = r.sudo, true
	default:
		c.sudo, c.known = false, false
	}
}

// dockerRun runs cmd on client and returns its output. release is called once the command has
// really ended, which can be after the timeout: the server may still be busy with it.
func dockerRun(client *sshx.Client, cmd string, timeout time.Duration, release func()) (string, string, error) {
	sess, err := client.SSHClient().NewSession()
	if err != nil {
		release()
		return "", "", fmt.Errorf("open session: %w", err)
	}
	defer sess.Close()
	var stdout, stderr syncBuffer
	sess.Stdout, sess.Stderr = &stdout, &stderr
	ran := make(chan error, 1)
	go func() {
		err := sess.Run(cmd)
		release()
		ran <- err
	}()
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case err := <-ran:
		return stdout.String(), stderr.String(), err
	case <-timer.C:
		return "", "", fmt.Errorf("docker did not answer within %s", timeout)
	}
}

// dockerCmd is the remote command for a script that starts with dockerPrelude. The mode argument
// tells the prelude whether sudo is known to be needed.
func dockerCmd(script string, sudo bool) string {
	mode := "plain"
	if sudo {
		mode = "sudo"
	}
	return posixSh(script) + " hui " + mode
}

// dockerReply is what the prelude said before the command's own output.
type dockerReply struct {
	seen    bool
	state   DockerState
	sudo    bool
	message string
	now     int64
}

// parseDockerReply takes the prelude's lines out of out and returns the rest. Lines are told apart
// by their first word, so anything a login script printed before them does no harm.
func parseDockerReply(out string) (dockerReply, []string) {
	var r dockerReply
	var rest []string
	for line := range strings.Lines(out) {
		line = strings.TrimRight(line, "\r\n")
		kind, arg, _ := strings.Cut(line, " ")
		switch kind {
		case "state":
			if f := strings.Fields(arg); len(f) == 2 {
				r.seen, r.state, r.sudo = true, dockerStateOf(f[0]), f[1] == "1"
			}
		case "message":
			r.message = arg
		case "now":
			r.now, _ = strconv.ParseInt(arg, 10, 64)
		default:
			rest = append(rest, line)
		}
	}
	return r, rest
}

// dockerStateOf maps the prelude's word to a state. A word it does not know is a host that does not
// answer as docker does.
func dockerStateOf(s string) DockerState {
	switch DockerState(s) {
	case DockerOK, DockerMissing, DockerDenied:
		return DockerState(s)
	}
	return DockerDown
}

// dockerMessage is what to show for a reply that is not ok.
func dockerMessage(r dockerReply) string {
	if r.message != "" {
		return r.message
	}
	switch r.state {
	case DockerMissing:
		return "docker is not installed on the server"
	case DockerDenied:
		return "this login may not use docker, and sudo did not help"
	case DockerDown:
		return "docker does not answer"
	}
	return ""
}

// dockerNotOK is the error for a reply that does not say ok.
func dockerNotOK(r dockerReply) error {
	if !r.seen {
		return errors.New("unexpected answer from docker")
	}
	return errors.New(dockerMessage(r))
}

// dockerFailure names a command that ended with an error, with docker's last stderr line.
func dockerFailure(what string, err error, stderr string) error {
	if msg := lastLine(stderr); msg != "" {
		return fmt.Errorf("%s: %s", what, msg)
	}
	return fmt.Errorf("%s: %w", what, err)
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}

// dockerInspect is one line of dockerInspectTemplate.
type dockerInspect struct {
	ID          string                     `json:"id"`
	Name        string                     `json:"name"`
	Image       string                     `json:"image"`
	State       string                     `json:"state"`
	Health      string                     `json:"health"`
	ExitCode    int                        `json:"exitCode"`
	OOMKilled   bool                       `json:"oomKilled"`
	StartedAt   string                     `json:"startedAt"`
	FinishedAt  string                     `json:"finishedAt"`
	Ports       map[string][]dockerBinding `json:"ports"`
	Project     string                     `json:"project"`
	Service     string                     `json:"service"`
	WorkingDir  string                     `json:"workingDir"`
	ConfigFiles string                     `json:"configFiles"`
	EnvFiles    string                     `json:"envFiles"`
}

// dockerBinding is where docker publishes one port. A port with no binding is not published.
type dockerBinding struct {
	HostIP   string `json:"HostIp"`
	HostPort string `json:"HostPort"`
}

// dockerContainers reads the inspect lines. Anything else is skipped; the result is never nil.
func dockerContainers(lines []string) []DockerContainer {
	out := []DockerContainer{}
	for _, line := range lines {
		var in dockerInspect
		if !strings.HasPrefix(line, "{") || json.Unmarshal([]byte(line), &in) != nil || in.ID == "" {
			continue
		}
		out = append(out, dockerContainerOf(in))
	}
	return out
}

func dockerContainerOf(in dockerInspect) DockerContainer {
	return DockerContainer{
		ID:          in.ID,
		Name:        strings.TrimPrefix(in.Name, "/"),
		Image:       in.Image,
		State:       in.State,
		Health:      in.Health,
		ExitCode:    in.ExitCode,
		OOMKilled:   in.OOMKilled,
		StartedAt:   dockerUnixTime(in.StartedAt),
		FinishedAt:  dockerUnixTime(in.FinishedAt),
		Ports:       dockerPorts(in.Ports),
		Project:     in.Project,
		Service:     in.Service,
		WorkingDir:  in.WorkingDir,
		ConfigFiles: composeFiles(in.WorkingDir, in.ConfigFiles),
		EnvFiles:    composeFiles(in.WorkingDir, in.EnvFiles),
	}
}

// dockerUnixTime reads docker's RFC 3339 time. Docker writes the zero time for "never".
func dockerUnixTime(s string) int64 {
	t, err := time.Parse(time.RFC3339Nano, s)
	if err != nil || t.IsZero() {
		return 0
	}
	return t.Unix()
}

// dockerPorts turns the published ports into a sorted list, one entry per binding.
func dockerPorts(m map[string][]dockerBinding) []DockerPort {
	out := []DockerPort{}
	for key, bindings := range m {
		port, proto, _ := strings.Cut(key, "/")
		containerPort, err := strconv.Atoi(port)
		if err != nil {
			continue
		}
		if proto == "" {
			proto = "tcp"
		}
		for _, b := range bindings {
			hostPort, err := strconv.Atoi(b.HostPort)
			if err != nil || hostPort <= 0 {
				continue
			}
			out = append(out, DockerPort{HostIP: b.HostIP, HostPort: hostPort, ContainerPort: containerPort, Protocol: proto})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.HostPort != b.HostPort {
			return a.HostPort < b.HostPort
		}
		if a.ContainerPort != b.ContainerPort {
			return a.ContainerPort < b.ContainerPort
		}
		if a.Protocol != b.Protocol {
			return a.Protocol < b.Protocol
		}
		return a.HostIP < b.HostIP
	})
	return out
}

// composeFiles splits Compose's config_files and environment_file labels. A relative entry is relative to the project's
// folder, which is how Compose reads it.
func composeFiles(dir, label string) []string {
	files := []string{}
	for _, f := range strings.Split(label, ",") {
		f = strings.TrimSpace(f)
		if f == "" {
			continue
		}
		if dir != "" && !path.IsAbs(f) {
			f = path.Join(dir, f)
		}
		files = append(files, f)
	}
	return files
}

// dockerUnits are the suffixes docker prints: decimal kB and binary KiB are both in use.
var dockerUnits = map[string]float64{
	"B": 1, "kB": 1e3, "KB": 1e3, "MB": 1e6, "GB": 1e9, "TB": 1e12,
	"KiB": 1 << 10, "MiB": 1 << 20, "GiB": 1 << 30, "TiB": 1 << 40,
}

// dockerSize reads a size such as "48.2MiB".
func dockerSize(s string) (int64, bool) {
	i := strings.IndexFunc(s, func(r rune) bool { return r != '.' && (r < '0' || r > '9') })
	if i <= 0 {
		return 0, false
	}
	n, err := strconv.ParseFloat(s[:i], 64)
	mult, ok := dockerUnits[s[i:]]
	if err != nil || !ok || !(n >= 0) {
		return 0, false
	}
	return int64(n * mult), true
}

// parseDockerUsage reads one line of docker stats. ok is false for a line it cannot read.
func parseDockerUsage(line string) (DockerUsage, bool) {
	var l struct {
		ID  string `json:"ID"`
		CPU string `json:"CPUPerc"`
		Mem string `json:"MemUsage"`
	}
	if json.Unmarshal([]byte(line), &l) != nil || l.ID == "" {
		return DockerUsage{}, false
	}
	cpu, err := strconv.ParseFloat(strings.TrimSuffix(strings.TrimSpace(l.CPU), "%"), 64)
	if err != nil || !(cpu >= 0) || math.IsInf(cpu, 0) {
		return DockerUsage{}, false
	}
	used, limit, found := strings.Cut(l.Mem, " / ")
	if !found {
		return DockerUsage{}, false
	}
	memUsed, ok1 := dockerSize(strings.TrimSpace(used))
	memLimit, ok2 := dockerSize(strings.TrimSpace(limit))
	if !ok1 || !ok2 {
		return DockerUsage{}, false
	}
	return DockerUsage{ID: l.ID, CPU: cpu, MemUsed: memUsed, MemLimit: memLimit}, true
}

// Docker lists alias's containers. An error means the connection; whatever is wrong with Docker
// itself is in State.
func (s *SessionService) Docker(alias string) (DockerView, error) {
	client, err := s.sshFor(alias)
	if err != nil {
		return DockerView{}, err
	}
	release, err := dockerBegin(client, "list")
	if err != nil {
		return DockerView{}, fmt.Errorf("docker on %q: %w", alias, err)
	}
	sudo, _ := dockerSudo(client)
	out, _, err := dockerRun(client, dockerCmd(dockerPrelude+dockerListBody, sudo), dockerListTimeout, release)
	if err != nil {
		return DockerView{}, fmt.Errorf("docker on %q: %w", alias, err)
	}
	r, rest := parseDockerReply(out)
	dockerRemember(client, r)
	if !r.seen {
		return DockerView{State: DockerDown, Message: "unexpected answer from docker", Containers: []DockerContainer{}}, nil
	}
	view := DockerView{State: r.state, Now: r.now, Containers: []DockerContainer{}}
	if r.state != DockerOK {
		view.Message = dockerMessage(r)
		return view, nil
	}
	view.Containers = dockerContainers(rest)
	for _, line := range rest {
		// Without this, a docker that does not know the template would look like one without containers.
		if strings.Contains(line, "template") && !strings.HasPrefix(line, "{") {
			return DockerView{}, fmt.Errorf("docker on %q: %s", alias, line)
		}
	}
	return view, nil
}

// DockerStats reads what alias's running containers use. It takes docker a second or two.
func (s *SessionService) DockerStats(alias string) ([]DockerUsage, error) {
	client, err := s.sshFor(alias)
	if err != nil {
		return nil, err
	}
	release, err := dockerBegin(client, "stats")
	if err != nil {
		return nil, fmt.Errorf("docker on %q: %w", alias, err)
	}
	sudo, _ := dockerSudo(client)
	script := dockerPrelude + "hui_run stats --no-stream --no-trunc --format '{{json .}}'\n"
	out, stderr, err := dockerRun(client, dockerCmd(script, sudo), dockerStatsTimeout, release)
	if err != nil {
		return nil, dockerFailure("docker stats", err, stderr)
	}
	r, rest := parseDockerReply(out)
	dockerRemember(client, r)
	if r.state != DockerOK {
		return nil, dockerNotOK(r)
	}
	usage := []DockerUsage{}
	for _, line := range rest {
		if u, ok := parseDockerUsage(line); ok {
			usage = append(usage, u)
		}
	}
	return usage, nil
}

// DockerAction runs "start", "stop" or "restart" on a container and waits until docker is done.
func (s *SessionService) DockerAction(alias, id, action string) error {
	if action != "start" && action != "stop" && action != "restart" {
		return fmt.Errorf("unknown container action %q", action)
	}
	if !dockerName.MatchString(id) {
		return fmt.Errorf("%q is not a container name or id", id)
	}
	client, err := s.sshFor(alias)
	if err != nil {
		return err
	}
	sudo, _ := dockerSudo(client)
	script := dockerPrelude + "hui_run " + action + " " + shellQuote(id) + " >/dev/null\n"
	out, stderr, err := dockerRun(client, dockerCmd(script, sudo), dockerActionTimeout, func() {})
	if err != nil {
		return dockerFailure("docker "+action, err, stderr)
	}
	r, _ := parseDockerReply(out)
	dockerRemember(client, r)
	if r.state != DockerOK {
		return dockerNotOK(r)
	}
	return nil
}

// DockerCommand returns the command line, for OpenCommand, that shows a container's "logs" live or
// opens a "shell" in it.
func (s *SessionService) DockerCommand(alias, kind, name string) (string, error) {
	if !dockerName.MatchString(name) {
		return "", fmt.Errorf("%q is not a container name or id", name)
	}
	var args string
	switch kind {
	case "logs":
		args = "logs -f --tail 1000 " + shellQuote(name)
	case "shell":
		args = "exec -it " + shellQuote(name) + " sh -c " + shellQuote(dockerShell)
	default:
		return "", fmt.Errorf("unknown container command %q", kind)
	}
	sudo, err := s.dockerSudoFor(alias)
	if err != nil {
		return "", err
	}
	return dockerTerminal(sudo, args), nil
}

// DockerComposeCommand returns the command line, for OpenCommand, for a whole project: "logs",
// "feed" (logs with docker's timestamps, to put the services in order), "restart", "update" (pull,
// then up -d), "up" or "stop".
func (s *SessionService) DockerComposeCommand(alias, kind string, p DockerProject) (string, error) {
	action, ok := dockerComposeKinds[kind]
	if !ok {
		return "", fmt.Errorf("unknown compose command %q", kind)
	}
	if p.Name == "" || hasControl(p.Name) {
		return "", fmt.Errorf("compose project name %q is not usable", p.Name)
	}
	if hasControl(p.WorkingDir) || (p.WorkingDir != "" && !path.IsAbs(p.WorkingDir)) {
		return "", fmt.Errorf("compose folder %q is not an absolute path", p.WorkingDir)
	}
	files, err := composePaths(p.WorkingDir, p.ConfigFiles)
	if err != nil {
		return "", err
	}
	envFiles, err := composePaths(p.WorkingDir, p.EnvFiles)
	if err != nil {
		return "", err
	}
	if len(files) == 0 && (kind == "update" || kind == "up") {
		return "", fmt.Errorf("the compose file of %s is unknown", p.Name)
	}
	args := []string{"-p", p.Name}
	if p.WorkingDir != "" {
		args = append(args, "--project-directory", p.WorkingDir)
	}
	for _, f := range files {
		args = append(args, "-f", f)
	}
	for _, f := range envFiles {
		args = append(args, "--env-file", f)
	}
	sudo, err := s.dockerSudoFor(alias)
	if err != nil {
		return "", err
	}
	quoted := make([]string, len(args))
	for i, a := range args {
		quoted[i] = shellQuote(a)
	}
	return dockerComposeScript(sudo, strings.Join(quoted, " "), action), nil
}

// composePaths checks the files a project names and makes them absolute.
func composePaths(dir string, names []string) ([]string, error) {
	var out []string
	for _, f := range names {
		if f == "" {
			continue
		}
		if hasControl(f) {
			return nil, fmt.Errorf("compose file %q is not usable", f)
		}
		if !path.IsAbs(f) {
			if dir == "" {
				return nil, fmt.Errorf("compose file %q is not an absolute path", f)
			}
			f = path.Join(dir, f)
		}
		out = append(out, f)
	}
	return out, nil
}

// dockerSudoFor says whether docker on alias needs sudo. When no command has told yet, it asks
// first; an error says why docker cannot be used.
func (s *SessionService) dockerSudoFor(alias string) (bool, error) {
	client, err := s.sshFor(alias)
	if err != nil {
		return false, err
	}
	if sudo, known := dockerSudo(client); known {
		return sudo, nil
	}
	out, stderr, err := dockerRun(client, dockerCmd(dockerPrelude, false), dockerProbeTimeout, func() {})
	if err != nil {
		return false, dockerFailure("docker", err, stderr)
	}
	r, _ := parseDockerReply(out)
	dockerRemember(client, r)
	if r.state != DockerOK {
		return false, dockerNotOK(r)
	}
	return r.sudo, nil
}

// dockerTerminal is the command for a terminal: it replaces the shell with docker, so the pty is
// docker's.
func dockerTerminal(sudo bool, args string) string {
	return posixSh(dockerEnv + `d=$(command -v docker 2>/dev/null) || { echo 'docker is not installed on the server' >&2; exit 127; }
exec ` + sudoWord(sudo) + `"$d" ` + args + "\n")
}

// dockerComposeScript runs docker compose, or docker-compose when the plugin is missing. args are
// quoted already; action is one of dockerComposeKinds.
func dockerComposeScript(sudo bool, args, action string) string {
	return posixSh(dockerEnv + fmt.Sprintf(`d=$(command -v docker 2>/dev/null)
if [ -n "$d" ] && %[1]s"$d" compose version >/dev/null 2>&1; then
  set -- %[1]s"$d" compose
elif dc=$(command -v docker-compose 2>/dev/null) && [ -n "$dc" ]; then
  set -- %[1]s"$dc"
else
  echo 'neither docker compose nor docker-compose is installed on the server' >&2
  exit 127
fi
set -- "$@" %[2]s
%[3]s
`, sudoWord(sudo), args, action))
}

// sudoWord is the sudo that runs docker in a terminal. It asks for a password there, as the user
// is at the terminal.
func sudoWord(sudo bool) string {
	if sudo {
		return "sudo "
	}
	return ""
}

// hasControl reports whether s has a control character, which no path or name may have here.
func hasControl(s string) bool {
	return strings.IndexFunc(s, unicode.IsControl) >= 0
}
