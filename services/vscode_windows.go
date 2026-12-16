//go:build windows

package services

import (
	"os/exec"
	"syscall"
)

// createNoWindow is CREATE_NO_WINDOW: code.cmd runs in cmd.exe, which would otherwise flash
// a console window, since hui is a GUI process without one.
const createNoWindow = 0x08000000

func hideConsole(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
}

// cmdMeta are the characters cmd.exe acts on inside or outside quotes when it runs code.cmd.
const cmdMeta = `"%&|<>^!`
