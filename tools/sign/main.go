// Command sign writes <checksums>.sig for a release, with the private key from
// $HUI_SIGNING_KEY (the base64 Ed25519 seed). The release workflow runs it; the
// updater checks the result against the public keys in internal/release.
//
//	go run ./tools/sign dist/hui_1.2.3_checksums.txt
package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"hui/internal/release"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "sign:", err)
		os.Exit(1)
	}
}

func run() error {
	if len(os.Args) != 2 {
		return fmt.Errorf("usage: sign <checksums file>")
	}
	path := os.Args[1]
	seed, err := base64.RawStdEncoding.DecodeString(strings.TrimSpace(os.Getenv("HUI_SIGNING_KEY")))
	if err != nil || len(seed) != ed25519.SeedSize {
		return fmt.Errorf("HUI_SIGNING_KEY is missing or not a base64 Ed25519 seed")
	}
	content, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	name := filepath.Base(path)
	sig := release.Verifier.Sign(ed25519.NewKeyFromSeed(seed), name, content)
	// Check against the compiled-in keys, so a secret that doesn't match them fails
	// the release here instead of breaking every installed updater.
	if err := release.Verifier.Verify(name, content, []byte(sig)); err != nil {
		return fmt.Errorf("the signing key does not match the public keys in internal/release: %w", err)
	}
	return os.WriteFile(path+".sig", []byte(sig+"\n"), 0o644)
}
