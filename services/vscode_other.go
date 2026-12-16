//go:build !windows

package services

import "os/exec"

func hideConsole(*exec.Cmd) {}

// cmdMeta is empty: "code" is a real executable here, with no shell in between.
const cmdMeta = ""
