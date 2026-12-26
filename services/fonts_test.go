package services

import (
	"os/exec"
	"runtime"
	"slices"
	"testing"
)

func TestTidyFonts(t *testing.T) {
	got := tidyFonts([]string{"MonoLisa", "", ".SF NS Mono", "consolas", " Hack ", "Consolas", "MonoLisa"})
	if want := []string{"Consolas", "Hack", "MonoLisa"}; !slices.Equal(got, want) {
		t.Errorf("tidyFonts = %q, want %q", got, want)
	}
}

// Asks the real system, so that the method table positions on Windows are checked in CI.
func TestFontsOfThisComputer(t *testing.T) {
	want := map[string]string{"windows": "Consolas", "darwin": "Menlo"}[runtime.GOOS]
	if want == "" {
		if _, err := exec.LookPath("fc-list"); err != nil {
			t.Skip("no fontconfig here")
		}
	}
	got, err := (&DesktopService{}).Fonts()
	if err != nil {
		t.Fatal(err)
	}
	if want != "" && !slices.Contains(got, want) {
		t.Errorf("Fonts() has no %s: %q", want, got)
	}
}
