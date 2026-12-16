// Package mcpbridge is `hui mcp`: it connects an MCP client's stdio to the running app's agent
// socket. It only moves bytes; the app speaks MCP on the other end (services.AgentService).
package mcpbridge

import (
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
)

// NotRunning is what `hui mcp` prints when there is nothing to talk to.
const NotRunning = "hui is not running, or its agent interface is off (Settings > Agent)"

// SocketPath is the agent socket: <config dir>/hui/agent.sock. A unix socket, also on Windows
// (10 and later), so the interface never listens on a network port.
func SocketPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("agent: config dir: %w", err)
	}
	return filepath.Join(dir, "hui", "agent.sock"), nil
}

// Run pipes stdin to the agent socket and the socket to stdout until either side closes,
// and returns the process exit code.
func Run(stdin io.Reader, stdout, stderr io.Writer) int {
	path, err := SocketPath()
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	return runAt(path, stdin, stdout, stderr)
}

// runAt is Run on the socket at path.
func runAt(path string, stdin io.Reader, stdout, stderr io.Writer) int {
	conn, err := net.Dial("unix", path)
	if err != nil {
		fmt.Fprintln(stderr, NotRunning)
		return 1
	}
	defer conn.Close()
	pipe(conn, stdin, stdout)
	return 0
}

// pipe copies in both directions and returns as soon as one direction ends. When stdin ends,
// the socket's write side is shut first, so the app sees the end and can answer what is in flight.
func pipe(conn net.Conn, stdin io.Reader, stdout io.Writer) {
	done := make(chan struct{}, 2)
	go func() {
		_, _ = io.Copy(conn, stdin)
		if uc, ok := conn.(*net.UnixConn); ok {
			if uc.CloseWrite() == nil {
				return // the app closes the socket when it is done, which ends the other copy
			}
		}
		done <- struct{}{}
	}()
	go func() {
		_, _ = io.Copy(stdout, conn)
		done <- struct{}{}
	}()
	<-done
}
