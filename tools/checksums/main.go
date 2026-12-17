// Command checksums writes a sha256sum-style checksums file for the release
// archives in a directory, the format the updater verifies against:
//
//	go run ./tools/checksums dist hui_1.2.3_checksums.txt
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "checksums:", err)
		os.Exit(1)
	}
}

func run() error {
	if len(os.Args) != 3 {
		return fmt.Errorf("usage: checksums <dir> <output name>")
	}
	dir, out := os.Args[1], os.Args[2]
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	var lines []string
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || (!strings.HasSuffix(name, ".zip") && !strings.HasSuffix(name, ".tar.gz")) {
			continue
		}
		sum, err := hashFile(filepath.Join(dir, name))
		if err != nil {
			return err
		}
		lines = append(lines, sum+"  "+name+"\n")
	}
	if len(lines) == 0 {
		return fmt.Errorf("no archives in %s", dir)
	}
	slices.Sort(lines)
	return os.WriteFile(filepath.Join(dir, out), []byte(strings.Join(lines, "")), 0o644)
}

func hashFile(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}
