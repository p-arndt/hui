package services

import (
	"slices"
	"testing"
)

// Remote authority plus optional folder, each as its own argv element.
func TestVSCodeArgs(t *testing.T) {
	cases := []struct {
		name, alias, dir string
		want             []string
	}{
		{"no folder", "web1", "", []string{"--remote", "ssh-remote+web1"}},
		{"with folder", "web1", "/srv/app", []string{"--remote", "ssh-remote+web1", "/srv/app"}},
		{"folder with spaces", "web1", "/srv/my app", []string{"--remote", "ssh-remote+web1", "/srv/my app"}},
		{"alias with a space", "prod db", "~", []string{"--remote", "ssh-remote+prod db", "~"}},
		{"metacharacters stay one argument", "web1", "/srv/$(whoami); rm -rf /",
			[]string{"--remote", "ssh-remote+web1", "/srv/$(whoami); rm -rf /"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := vscodeArgs(tc.alias, tc.dir)
			if err != nil || !slices.Equal(got, tc.want) {
				t.Fatalf("vscodeArgs(%q, %q) = %q, %v; want %q", tc.alias, tc.dir, got, err, tc.want)
			}
		})
	}
}

func TestVSCodeArgsRefuses(t *testing.T) {
	for _, tc := range []struct{ alias, dir string }{{"", "/srv"}, {"web1", "--disable-extensions"}, {"web1", "-n"}} {
		if got, err := vscodeArgs(tc.alias, tc.dir); err == nil {
			t.Fatalf("vscodeArgs(%q, %q) = %q, want an error", tc.alias, tc.dir, got)
		}
	}
}
