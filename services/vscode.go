package services

import (
	"errors"
	"os/exec"
)

// openVSCode is a variable so tests can observe the launch without starting VS Code.
var openVSCode = launchVSCode

// launchVSCode opens the host alias in VS Code Remote-SSH, in dir if it is not empty. The
// alias resolves through ~/.ssh/config, which the hop store's Include covers. "code" runs
// directly, not through "cmd /c", so nothing in alias or dir is re-parsed by a shell.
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
	return cmd.Start()
}

// vscodeArgs builds the "code" argument list. A dir starting with "-" is refused: code
// would read it as a flag.
func vscodeArgs(alias, dir string) ([]string, error) {
	if alias == "" {
		return nil, errors.New("no host alias")
	}
	if len(dir) > 0 && dir[0] == '-' {
		return nil, errors.New("remote folder must not start with '-'")
	}
	args := []string{"--remote", "ssh-remote+" + alias}
	if dir != "" {
		args = append(args, dir)
	}
	return args, nil
}
