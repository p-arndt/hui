package services

import "testing"

func TestWithin(t *testing.T) {
	cases := []struct {
		p, dir string
		want   bool
	}{
		{"/a/b", "/a/b", true},
		{"/a/b/c", "/a/b", true},
		{"/a/bc", "/a/b", false},
		{"/a", "/a/b", false},
		{"/x", "/", true},
	}
	for _, c := range cases {
		if got := within(c.p, c.dir); got != c.want {
			t.Errorf("within(%q, %q) = %v, want %v", c.p, c.dir, got, c.want)
		}
	}
}

func TestUniqueRemotePath(t *testing.T) {
	taken := map[string]bool{"/d/name": true, "/d/name (1)": true, "/d/a.yml": true, "/d/.bashrc": true}
	exists := func(p string) bool { return taken[p] }
	cases := []struct {
		dir, name string
		isDir     bool
		want      string
	}{
		{"/d", "name", true, "/d/name (2)"},
		{"/", "free", false, "/free"},
		{"/d", "a.yml", false, "/d/a (1).yml"},
		{"/d", "a.yml", true, "/d/a.yml (1)"},
		{"/d", ".bashrc", false, "/d/.bashrc (1)"},
	}
	for _, c := range cases {
		if got := uniqueRemotePath(c.dir, c.name, c.isDir, exists); got != c.want {
			t.Errorf("uniqueRemotePath(%q, %q, %v) = %q, want %q", c.dir, c.name, c.isDir, got, c.want)
		}
	}
}

func TestCopyTarget(t *testing.T) {
	taken := map[string]bool{"/a/f.txt": true, "/b/f.txt": true, "/a/d": true, "/x/d": true}
	exists := func(p string) bool { return taken[p] }
	cases := []struct {
		name                   string
		src, dstDir            string
		isDir, same, overwrite bool
		dst                    string
		replace, err           bool
	}{
		{"free name", "/a/f.txt", "/c", false, true, false, "/c/f.txt", false, false},
		{"same folder makes a numbered copy", "/a/f.txt", "/a", false, true, true, "/a/f (1).txt", false, false},
		{"clash without overwrite keeps both", "/a/f.txt", "/b", false, true, false, "/b/f (1).txt", false, false},
		{"clash with overwrite replaces", "/a/f.txt", "/b", false, true, true, "/b/f.txt", true, false},
		{"other host may replace a same path", "/a/f.txt", "/a", false, false, true, "/a/f.txt", true, false},
		{"folder into itself", "/a/d", "/a/d", true, true, false, "", false, true},
		{"folder into its child", "/a/d", "/a/d/sub", true, true, false, "", false, true},
		{"other host has no into-itself rule", "/a/d", "/a/d", true, false, false, "/a/d/d", false, false},
		{"replacing an entry holding the source", "/x/d/d", "/x", true, true, true, "", false, true},
		{"root", "/", "/a", true, true, false, "", false, true},
	}
	for _, c := range cases {
		dst, replace, err := copyTarget(c.src, c.dstDir, c.isDir, c.same, c.overwrite, exists)
		if (err != nil) != c.err || dst != c.dst || replace != c.replace {
			t.Errorf("%s: copyTarget = (%q, %v, %v), want (%q, %v, err=%v)", c.name, dst, replace, err, c.dst, c.replace, c.err)
		}
	}
}

func TestPosixSh(t *testing.T) {
	if got, want := posixSh(`echo $$; cp -- 'a'`), `sh -c 'echo $$; cp -- '\''a'\'''`; got != want {
		t.Errorf("posixSh = %q, want %q", got, want)
	}
}
