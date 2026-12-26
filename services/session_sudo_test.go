package services

import (
	"bufio"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"
)

const (
	sudoAlias    = "sudo-live"
	sudoPassword = "corr3ct horse"
)

// fakeSudo plays a server's sudo behind testSSH.Exec: it answers the probe, asks for the password as
// -S does and then collects what the write script would put into the file.
type fakeSudo struct {
	free    bool   // no password needed
	refuses string // printed instead of running anything
	silent  bool   // never says anything

	mu      sync.Mutex
	written string // everything on stdin once the script runs
	ran     bool
}

func (f *fakeSudo) exec(cmd string, stdin io.Reader, stdout, stderr io.Writer) uint32 {
	args := strings.Split(strings.TrimSuffix(cmd, "'"), "' '")
	ready := args[len(args)-1]
	in := bufio.NewReader(stdin)
	switch {
	case f.silent:
		_, _ = io.Copy(io.Discard, in)
		return 1
	case f.refuses != "":
		fmt.Fprintln(stderr, f.refuses)
		return 1
	case strings.Contains(cmd, "'-n'"):
		if !f.free {
			fmt.Fprintln(stderr, "sudo: a password is required")
			return 1
		}
	default:
		prompt := args[3]
		for tries := 0; ; tries++ {
			if tries == 3 {
				fmt.Fprintln(stderr, "sudo: 3 incorrect password attempts")
				return 1
			}
			fmt.Fprint(stderr, prompt)
			line, err := in.ReadString('\n')
			if err != nil {
				fmt.Fprintln(stderr, "\nsudo: no password was provided")
				return 1
			}
			if line == sudoPassword+"\n" {
				break
			}
			fmt.Fprintln(stderr, "\nSorry, try again.")
		}
	}
	if ready == "true" {
		return 0
	}
	fmt.Fprintln(stdout, ready)
	data, _ := io.ReadAll(in)
	f.mu.Lock()
	defer f.mu.Unlock()
	f.written, f.ran = string(data), true
	return 0
}

func (f *fakeSudo) result() (string, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.written, f.ran
}

func sudoSetup(t *testing.T, exec func(string, io.Reader, io.Writer, io.Writer) uint32) (*SessionService, *testSSH) {
	t.Helper()
	srv := newTestSSH(t, sudoAlias)
	srv.Exec = exec
	s, _, _ := connectTestSession(t, srv)
	return s, srv
}

// noPasswordIn fails the test if the password shows up in a command the server saw or in err.
func noPasswordIn(t *testing.T, srv *testSSH, err error, password string) {
	t.Helper()
	for _, c := range srv.Commands() {
		if strings.Contains(c, password) {
			t.Errorf("the password is in a command: %s", c)
		}
	}
	if err != nil && strings.Contains(err.Error(), password) {
		t.Errorf("the password is in the error: %v", err)
	}
}

func TestSudoSaveWithoutPassword(t *testing.T) {
	f := &fakeSudo{free: true}
	s, _ := sudoSetup(t, f.exec)
	got, err := s.WriteTextSudo(sudoAlias, "/etc/app.conf", "a\nb\n", "")
	if err != nil || got.Kind != "ok" {
		t.Fatalf("WriteTextSudo = %q, %v; want ok", got.Kind, err)
	}
	if text, _ := f.result(); text != "a\nb\n" {
		t.Errorf("the script read %q", text)
	}
}

func TestSudoSaveAsksForAPassword(t *testing.T) {
	f := &fakeSudo{}
	s, srv := sudoSetup(t, f.exec)
	save := func(password string) string {
		t.Helper()
		got, err := s.WriteTextSudo(sudoAlias, "/etc/app.conf", "secret content\n", password)
		if err != nil {
			t.Fatalf("WriteTextSudo: %v", err)
		}
		return got.Kind
	}

	if kind := save(""); kind != "password" {
		t.Fatalf("without a password = %q, want password", kind)
	}
	if kind := save("wr0ng guess"); kind != "wrong" {
		t.Fatalf("with a wrong password = %q, want wrong", kind)
	}
	if kind := save(sudoPassword + "\nmore"); kind != "wrong" {
		t.Fatalf("with a line break in the password = %q, want wrong", kind)
	}
	if text, ran := f.result(); ran {
		t.Fatalf("something was written before the password was right: %q", text)
	}
	if kind := save(sudoPassword); kind != "ok" {
		t.Fatalf("with the password = %q, want ok", kind)
	}
	if text, _ := f.result(); text != "secret content\n" {
		t.Errorf("the script read %q; want the content alone", text)
	}
	noPasswordIn(t, srv, nil, sudoPassword)
	noPasswordIn(t, srv, nil, "wr0ng guess")
}

// A password for a sudo that turns out to need none must not end up in the file.
func TestSudoSaveKeepsAnUnusedPasswordOutOfTheFile(t *testing.T) {
	f := &fakeSudo{}
	s, _ := sudoSetup(t, func(cmd string, stdin io.Reader, stdout, stderr io.Writer) uint32 {
		return f.exec(strings.Replace(cmd, "'-S' '-p'", "'-n' '-p'", 1), stdin, stdout, stderr)
	})
	f.free = true
	got, err := s.WriteTextSudo(sudoAlias, "/etc/app.conf", "content", sudoPassword)
	if err != nil || got.Kind != "ok" {
		t.Fatalf("WriteTextSudo = %q, %v; want ok", got.Kind, err)
	}
	if text, _ := f.result(); text != "content" {
		t.Errorf("the script read %q; want the content alone", text)
	}
}

func TestSudoSaveExplainsRefusals(t *testing.T) {
	cases := []struct{ says, want string }{
		{"sudo: sorry, you must have a tty to run sudo", "terminal only"},
		{"eve is not in the sudoers file.", "may not do this"},
		{"Sorry, user eve is not allowed to execute '/bin/sh' as root on web.", "may not do this"},
		{"sudo: I'm sorry eve. I'm afraid I can't do that", "may not do this"},
		{"sudo: /etc/sudo.conf is broken", "/etc/sudo.conf is broken"},
	}
	for _, c := range cases {
		f := &fakeSudo{refuses: c.says}
		s, srv := sudoSetup(t, f.exec)
		for _, password := range []string{"", sudoPassword} {
			_, err := s.WriteTextSudo(sudoAlias, "/etc/app.conf", "x", password)
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("%q: error = %v, want %q in it", c.says, err, c.want)
			}
			noPasswordIn(t, srv, err, sudoPassword)
		}
	}

	s, _ := sudoSetup(t, nil) // every command ends with 127
	if _, err := s.WriteTextSudo(sudoAlias, "/etc/app.conf", "x", ""); err == nil || !strings.Contains(err.Error(), "not installed") {
		t.Errorf("without sudo: error = %v", err)
	}
	if _, err := s.WriteTextSudo(sudoAlias, "app.conf", "x", ""); err == nil {
		t.Error("a relative path was accepted")
	}
}

func TestSudoSaveReportsALostConnection(t *testing.T) {
	drop := make(chan struct{})
	s, srv := sudoSetup(t, func(cmd string, stdin io.Reader, stdout, stderr io.Writer) uint32 {
		args := strings.Split(strings.TrimSuffix(cmd, "'"), "' '")
		fmt.Fprint(stderr, args[3])
		_, _ = bufio.NewReader(stdin).ReadString('\n')
		fmt.Fprintln(stdout, args[len(args)-1])
		close(drop)
		_, _ = io.Copy(io.Discard, stdin)
		time.Sleep(time.Second) // the connection goes first
		return 1
	})
	go func() {
		<-drop
		srv.DropConnections()
	}()
	_, err := s.WriteTextSudo(sudoAlias, "/etc/app.conf", "x", sudoPassword)
	if err == nil || !strings.HasSuffix(err.Error(), "the connection was lost before the server confirmed the save") {
		t.Fatalf("error = %v, want the lost connection", err)
	}
	noPasswordIn(t, srv, err, sudoPassword)
}

func TestSudoSaveGivesUpOnASilentSudo(t *testing.T) {
	old := sudoPatience
	sudoPatience = 50 * time.Millisecond
	t.Cleanup(func() { sudoPatience = old })
	f := &fakeSudo{silent: true}
	s, srv := sudoSetup(t, f.exec)
	_, err := s.WriteTextSudo(sudoAlias, "/etc/app.conf", "x", sudoPassword)
	if err == nil || !strings.Contains(err.Error(), "did not answer") {
		t.Fatalf("error = %v, want errSudoStuck", err)
	}
	noPasswordIn(t, srv, err, sudoPassword)
}

// The frontend offers sudo for an error that ends in these words.
func TestWriteTextSaysPermissionDenied(t *testing.T) {
	s, srv := filesLiveSetup(t)
	srv.DenyWrites.Store(true)
	err := s.WriteText(filesLiveAlias, "/etc.conf", "x")
	if err == nil || !strings.HasSuffix(err.Error(), "permission denied") {
		t.Fatalf("WriteText = %v, want an error that ends in \"permission denied\"", err)
	}
}

// shellSudo runs the commands in a real sh, with a sudo in PATH that asks like the real one and then
// runs the script as the current user. limit cuts stdin off after so many bytes, as a lost
// connection would (0: no limit).
func shellSudo(t *testing.T, limit int64) func(string, io.Reader, io.Writer, io.Writer) uint32 {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("needs a POSIX sh and file modes")
	}
	bin := t.TempDir()
	script := `#!/bin/sh
prompt=
while [ $# -gt 0 ]; do
  case $1 in
    -p) prompt=$2; shift 2 ;;
    --) shift; break ;;
    -*) shift ;;
    *) break ;;
  esac
done
if [ -n "$prompt" ]; then
  printf %s "$prompt" >&2
  IFS= read -r line
  [ "$line" = "` + sudoPassword + `" ] || { printf %s "$prompt" >&2; read -r line; exit 1; }
fi
exec "$@"
`
	if err := os.WriteFile(filepath.Join(bin, "sudo"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return func(cmd string, stdin io.Reader, stdout, stderr io.Writer) uint32 {
		c := exec.Command("/bin/sh", "-c", cmd)
		c.Env = []string{"PATH=" + bin + ":/usr/bin:/bin"}
		c.Stdout, c.Stderr = stdout, stderr
		in, err := c.StdinPipe()
		if err != nil {
			return 126
		}
		if limit > 0 {
			stdin = io.LimitReader(stdin, limit)
		}
		go func() {
			_, _ = io.Copy(in, stdin)
			in.Close()
		}()
		if err := c.Run(); err != nil {
			return 1
		}
		return 0
	}
}

func onlyEntries(t *testing.T, dir string, want ...string) {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, e := range entries {
		got = append(got, e.Name())
	}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Errorf("folder holds %q, want %q", got, want)
	}
}

func TestSudoScriptReplacesFiles(t *testing.T) {
	s, srv := sudoSetup(t, shellSudo(t, 0))
	content := strings.Repeat("line with 'quotes' and \\ backslashes\n", 5000) + "no newline at the end"
	for _, name := range []string{"app.conf", "with space", "it's", "-rf", "new\nline", "ends in newline\n", "$(id)", "back\\slash"} {
		dir := t.TempDir()
		file := filepath.Join(dir, name)
		if err := os.WriteFile(file, []byte("old"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chmod(file, 0o754); err != nil {
			t.Fatal(err)
		}
		got, err := s.WriteTextSudo(sudoAlias, file, content, sudoPassword)
		if err != nil || got.Kind != "ok" {
			t.Errorf("%q: WriteTextSudo = %q, %v", name, got.Kind, err)
			continue
		}
		data, _ := os.ReadFile(file)
		if string(data) != content {
			t.Errorf("%q: read back %d bytes, want %d", name, len(data), len(content))
		}
		if fi, err := os.Stat(file); err != nil || fi.Mode().Perm() != 0o754 {
			t.Errorf("%q: mode = %v, %v; want 0754", name, fi.Mode().Perm(), err)
		}
		onlyEntries(t, dir, name)
	}
	noPasswordIn(t, srv, nil, sudoPassword)
}

func TestSudoScriptFollowsLinks(t *testing.T) {
	s, _ := sudoSetup(t, shellSudo(t, 0))
	dir := t.TempDir()
	for _, d := range []string{"real", "links"} {
		if err := os.Mkdir(filepath.Join(dir, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	real, link := filepath.Join(dir, "real", "a b.conf"), filepath.Join(dir, "links", "a.conf")
	if err := os.WriteFile(real, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("../real/a b.conf", link); err != nil {
		t.Fatal(err)
	}
	if got, err := s.WriteTextSudo(sudoAlias, link, "new", ""); err != nil || got.Kind != "ok" {
		t.Fatalf("WriteTextSudo = %q, %v", got.Kind, err)
	}
	if fi, err := os.Lstat(link); err != nil || fi.Mode()&os.ModeSymlink == 0 {
		t.Errorf("the link was replaced: %v, %v", fi, err)
	}
	if data, _ := os.ReadFile(real); string(data) != "new" {
		t.Errorf("target = %q, want new", data)
	}
	onlyEntries(t, filepath.Dir(real), "a b.conf")
}

func TestSudoScriptCreatesAMissingFile(t *testing.T) {
	s, _ := sudoSetup(t, shellSudo(t, 0))
	file := filepath.Join(t.TempDir(), "fresh.conf")
	if got, err := s.WriteTextSudo(sudoAlias, file, "", ""); err != nil || got.Kind != "ok" {
		t.Fatalf("WriteTextSudo = %q, %v", got.Kind, err)
	}
	if fi, err := os.Stat(file); err != nil || fi.Size() != 0 || fi.Mode().Perm() != 0o644 {
		t.Errorf("fresh file = %v, %v; want an empty 0644 file", fi, err)
	}
}

func TestSudoScriptKeepsTheFileWhenContentIsCutOff(t *testing.T) {
	content := strings.Repeat("0123456789", 1000)
	s, srv := sudoSetup(t, shellSudo(t, int64(len(sudoPassword)+1+4000)))
	dir := t.TempDir()
	file := filepath.Join(dir, "app.conf")
	if err := os.WriteFile(file, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err := s.WriteTextSudo(sudoAlias, file, content, sudoPassword)
	if err == nil || !strings.Contains(err.Error(), "did not arrive completely") {
		t.Fatalf("error = %v, want the content reported as incomplete", err)
	}
	if data, _ := os.ReadFile(file); string(data) != "old" {
		t.Errorf("file = %d bytes, want the old content", len(data))
	}
	onlyEntries(t, dir, "app.conf")
	noPasswordIn(t, srv, err, sudoPassword)
}

func TestSudoScriptRefusesFoldersAndMissingFolders(t *testing.T) {
	s, _ := sudoSetup(t, shellSudo(t, 0))
	dir := t.TempDir()
	if _, err := s.WriteTextSudo(sudoAlias, dir, "x", ""); err == nil || !strings.Contains(err.Error(), "not a regular file") {
		t.Errorf("a folder: error = %v", err)
	}
	if _, err := s.WriteTextSudo(sudoAlias, dir+"/no/such/file", "x", ""); err == nil {
		t.Error("a file in a missing folder was written")
	}
}
