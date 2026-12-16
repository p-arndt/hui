package mcpbridge

import (
	"bytes"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestRunPipesBothWays: stdin reaches the socket, the end of stdin reaches it as EOF, and what
// the app answers before closing reaches stdout.
func TestRunPipesBothWays(t *testing.T) {
	dir, err := os.MkdirTemp("", "huib")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	sock := filepath.Join(dir, "a.sock")
	ln, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		io.Copy(c, c) // echo until the bridge shuts its write side
		c.Close()
	}()

	var out, errOut bytes.Buffer
	if code := runAt(sock, strings.NewReader("hello\n"), &out, &errOut); code != 0 {
		t.Fatalf("exit %d: %s", code, errOut.String())
	}
	if out.String() != "hello\n" {
		t.Fatalf("stdout = %q", out.String())
	}
}

func TestRunWithoutApp(t *testing.T) {
	var out, errOut bytes.Buffer
	sock := filepath.Join(t.TempDir(), "none.sock")
	if code := runAt(sock, strings.NewReader(""), &out, &errOut); code != 1 || !strings.Contains(errOut.String(), NotRunning) {
		t.Fatalf("exit %d, stderr %q", code, errOut.String())
	}
}
