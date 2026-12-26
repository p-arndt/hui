//go:build !darwin && !windows

package services

import (
	"fmt"
	"os/exec"
	"strings"
)

func fontFamilies() ([]string, error) {
	out, err := exec.Command("fc-list", "--format", "%{family[0]}\n").Output()
	if err != nil {
		return nil, fmt.Errorf("list fonts: %w", err)
	}
	return strings.Split(string(out), "\n"), nil
}
