// Command wininfo writes the version from VERSION into build/windows/info.json, the
// Windows file properties linked into hui.exe. stamp runs it after every version
// bump (.stamp.yml hooks), since info.json holds the version four times.
//
// The numeric fields take only major.minor.patch: Windows file versions cannot
// carry a pre-release suffix. The text fields get the full version.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
)

const (
	versionFile = "VERSION"
	infoFile    = "build/windows/info.json"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "wininfo:", err)
		os.Exit(1)
	}
}

func run() error {
	raw, err := os.ReadFile(versionFile)
	if err != nil {
		return err
	}
	full := strings.TrimSpace(string(raw))
	numeric, _, _ := strings.Cut(full, "-")

	data, err := os.ReadFile(infoFile)
	if err != nil {
		return err
	}
	var info map[string]any
	if err := json.Unmarshal(data, &info); err != nil {
		return fmt.Errorf("%s: %w", infoFile, err)
	}
	fixed, ok := info["fixed"].(map[string]any)
	if !ok {
		return fmt.Errorf("%s: no \"fixed\" object", infoFile)
	}
	fixed["file_version"] = numeric
	fixed["product_version"] = numeric
	langs, _ := info["info"].(map[string]any)
	for _, l := range langs {
		if strs, ok := l.(map[string]any); ok {
			strs["FileVersion"] = full
			strs["ProductVersion"] = full
		}
	}

	out, err := json.MarshalIndent(info, "", "\t")
	if err != nil {
		return err
	}
	return os.WriteFile(infoFile, append(out, '\n'), 0o644)
}
