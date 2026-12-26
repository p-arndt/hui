package services

import (
	"slices"
	"strings"
)

// Fonts lists the font families installed on this computer by the names CSS knows them by. The web
// view cannot list them itself, and not every one of them suits a terminal.
func (s *DesktopService) Fonts() ([]string, error) {
	names, err := fontFamilies()
	if err != nil {
		return nil, err
	}
	return tidyFonts(names), nil
}

// tidyFonts sorts names without regard to case and drops blanks, repeats and the hidden system
// fonts of macOS, whose names start with a dot.
func tidyFonts(names []string) []string {
	out := make([]string, 0, len(names))
	for _, n := range names {
		if n = strings.TrimSpace(n); n != "" && !strings.HasPrefix(n, ".") {
			out = append(out, n)
		}
	}
	slices.SortFunc(out, func(a, b string) int {
		if c := strings.Compare(strings.ToLower(a), strings.ToLower(b)); c != 0 {
			return c
		}
		return strings.Compare(a, b)
	})
	return slices.CompactFunc(out, strings.EqualFold)
}
