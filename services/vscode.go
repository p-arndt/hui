package services

import (
	"errors"
	"fmt"
	"os/exec"
	"strings"
)

// openVSCode is a variable so tests can observe the launch without starting VS Code.
var openVSCode = launchVSCode

// launchVSCode opens the host alias in VS Code Remote-SSH, in dir if it is not empty. The
// alias resolves through ~/.ssh/config, which the hop store's Include covers. On Windows
// "code" is code.cmd, which runs through cmd.exe; vscodeArgs refuses what cmd.exe would read.
func launchVSCode(alias, dir string) error {
	args, err := vscodeArgs(alias, dir)
	if err != nil {
		return err
	}
	bin, err := exec.LookPath("code")
	if err != nil {
		return errors.New(`VS Code's "code" command is not on PATH`)
	}
	cmd := exec.Command(bin, args...)
	hideConsole(cmd)
	if err := cmd.Start(); err != nil {
		return err
	}
	// The CLI hands off to the VS Code window and exits; reap it.
	go func() { _ = cmd.Wait() }()
	return nil
}

// vscodeArgs builds the "code" argument list. A dir starting with "-" is refused: code
// would read it as a flag. So is any of cmdMeta in alias or dir: Go quotes arguments for
// CommandLineToArgv, not for cmd.exe, so a folder named `x" & calc & "` on the server
// would run calc here.
func vscodeArgs(alias, dir string) ([]string, error) {
	if alias == "" {
		return nil, errors.New("no host alias")
	}
	if len(dir) > 0 && dir[0] == '-' {
		return nil, errors.New("remote folder must not start with '-'")
	}
	if strings.ContainsAny(alias, cmdMeta) {
		return nil, fmt.Errorf("VS Code cannot be started for a host alias containing any of %q", cmdMeta)
	}
	if strings.ContainsAny(dir, cmdMeta) {
		return nil, fmt.Errorf("VS Code cannot be started for a folder containing any of %q", cmdMeta)
	}
	args := []string{"--remote", "ssh-remote+" + alias}
	if dir != "" {
		args = append(args, dir)
	}
	return args, nil
}
