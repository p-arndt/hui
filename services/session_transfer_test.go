package services

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestShellQuote(t *testing.T) {
	cases := map[string]string{
		"":                      "''",
		"plain":                 "'plain'",
		"it's":                  `'it'\''s'`,
		"$(rm -rf x) `y` \"z\"": "'$(rm -rf x) `y` \"z\"'",
		"a'b'c":                 `'a'\''b'\''c'`,
	}
	for in, want := range cases {
		if got := shellQuote(in); got != want {
			t.Errorf("shellQuote(%q) = %s, want %s", in, got, want)
		}
	}
}

func TestArchiveRelStripsTopFolder(t *testing.T) {
	cases := map[string]string{
		"pkg/":        "",
		"pkg":         "",
		"pkg/a/b.txt": "a/b.txt",
		"pkg/c.txt":   "c.txt",
	}
	for in, want := range cases {
		got, err := archiveRel(in)
		if err != nil || got != want {
			t.Errorf("archiveRel(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
}

func TestUnsafeNamesRejected(t *testing.T) {
	for _, name := range []string{"/abs/x", "pkg/../../evil", "pkg/..", "..", `pkg\..\x`, `pkg/a\b`} {
		if _, err := archiveRel(name); !errors.Is(err, errUnsafePath) {
			t.Errorf("archiveRel(%q) err = %v, want errUnsafePath", name, err)
		}
	}
	root := t.TempDir()
	for _, rel := range unsafeLocalRels() {
		if _, err := localPathFor(root, rel); !errors.Is(err, errUnsafePath) {
			t.Errorf("localPathFor(%q) err = %v, want errUnsafePath", rel, err)
		}
	}
}

// tarWith builds an in-memory tar with the given header/content pairs.
func tarWith(t *testing.T, entries []tar.Header, bodies map[string]string) io.Reader {
	t.Helper()
	var buf bytes.Buffer
	tw := tar.NewWriter(&buf)
	for _, h := range entries {
		h := h
		body := bodies[h.Name]
		if h.Typeflag == tar.TypeReg {
			h.Size = int64(len(body))
		}
		if err := tw.WriteHeader(&h); err != nil {
			t.Fatal(err)
		}
		if h.Typeflag == tar.TypeReg {
			if _, err := tw.Write([]byte(body)); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	return &buf
}

func TestExtractTarRejectsTraversal(t *testing.T) {
	parent := t.TempDir()
	dst := filepath.Join(parent, "target")
	if err := os.Mkdir(dst, 0o755); err != nil {
		t.Fatal(err)
	}
	r := tarWith(t, []tar.Header{
		{Name: "pkg/ok.txt", Typeflag: tar.TypeReg},
		{Name: "pkg/../../escaped.txt", Typeflag: tar.TypeReg},
	}, map[string]string{"pkg/ok.txt": "ok", "pkg/../../escaped.txt": "bad"})

	_, err := extractTar(context.Background(), r, dst, nil)
	if !errors.Is(err, errUnsafePath) {
		t.Fatalf("extract err = %v, want errUnsafePath", err)
	}
	if _, err := os.Lstat(filepath.Join(parent, "escaped.txt")); err == nil {
		t.Fatal("traversal wrote outside the target")
	}
}

func TestExtractTarStripsTopFolderAndSkipsLinks(t *testing.T) {
	dst := t.TempDir()
	r := tarWith(t, []tar.Header{
		{Name: "pkg/", Typeflag: tar.TypeDir},
		{Name: "pkg/a.txt", Typeflag: tar.TypeReg},
		{Name: "pkg/sub/", Typeflag: tar.TypeDir},
		{Name: "pkg/sub/b.txt", Typeflag: tar.TypeReg},
		{Name: "pkg/link", Typeflag: tar.TypeSymlink, Linkname: "/etc/passwd"},
	}, map[string]string{"pkg/a.txt": "A", "pkg/sub/b.txt": "B"})

	n, err := extractTar(context.Background(), r, dst, nil)
	if err != nil {
		t.Fatalf("extract: %v", err)
	}
	if n != 2 {
		t.Errorf("done = %d, want 2", n)
	}
	assertFile(t, filepath.Join(dst, "a.txt"), "A")
	assertFile(t, filepath.Join(dst, "sub", "b.txt"), "B")
	if _, err := os.Lstat(filepath.Join(dst, "pkg")); err == nil {
		t.Error("top folder was not stripped")
	}
	if _, err := os.Lstat(filepath.Join(dst, "link")); err == nil {
		t.Error("symlink was created")
	}
}

func TestExtractTarStopsWhenCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	r := tarWith(t, []tar.Header{{Name: "pkg/a.txt", Typeflag: tar.TypeReg}}, map[string]string{"pkg/a.txt": "A"})
	if _, err := extractTar(ctx, r, t.TempDir(), nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled", err)
	}
	if got := cancelErr(ctx, context.Canceled); got != errCancelled {
		t.Errorf("cancelErr = %v, want errCancelled", got)
	}
}

func TestLocalTarRoundTrip(t *testing.T) {
	src := t.TempDir()
	root := filepath.Join(src, "folder")
	must(t, os.MkdirAll(filepath.Join(root, "sub", "deeper"), 0o755))
	must(t, os.MkdirAll(filepath.Join(root, "empty"), 0o755))
	must(t, os.WriteFile(filepath.Join(root, "a.txt"), []byte("alpha"), 0o644))
	must(t, os.WriteFile(filepath.Join(root, "sub", "deeper", "b.bin"), bytes.Repeat([]byte{1, 2, 3}, 50000), 0o600))
	linked := os.Symlink(filepath.Join(root, "a.txt"), filepath.Join(root, "link")) == nil

	nodes, total, err := localTree(root)
	if err != nil {
		t.Fatalf("localTree: %v", err)
	}
	if want := int64(len("alpha") + 150000); total != want {
		t.Errorf("total = %d, want %d", total, want)
	}

	var archive bytes.Buffer
	tw := tar.NewWriter(&archive)
	n, err := writeTarTree(context.Background(), tw, nodes, func(n treeNode) (io.ReadCloser, error) {
		return os.Open(n.Src)
	}, func(int64) {})
	if err != nil {
		t.Fatalf("writeTarTree: %v", err)
	}
	if n != total {
		t.Errorf("written = %d, want %d", n, total)
	}
	must(t, tw.Close())

	dst := t.TempDir()
	if _, err := extractTar(context.Background(), &archive, dst, nil); err != nil {
		t.Fatalf("extractTar: %v", err)
	}
	assertFile(t, filepath.Join(dst, "a.txt"), "alpha")
	assertFile(t, filepath.Join(dst, "sub", "deeper", "b.bin"), string(bytes.Repeat([]byte{1, 2, 3}, 50000)))
	if info, err := os.Stat(filepath.Join(dst, "empty")); err != nil || !info.IsDir() {
		t.Errorf("empty folder not recreated: %v", err)
	}
	if linked {
		if _, err := os.Lstat(filepath.Join(dst, "link")); err == nil {
			t.Error("symlink survived the round trip")
		}
	}
}

func TestUniqueLocalPath(t *testing.T) {
	taken := map[string]bool{
		filepath.Join("dir", "name"):     true,
		filepath.Join("dir", "name (1)"): true,
	}
	exists := func(p string) bool { return taken[p] }
	if got, want := uniqueLocalPath("dir", "name", exists), filepath.Join("dir", "name (2)"); got != want {
		t.Errorf("uniqueLocalPath = %q, want %q", got, want)
	}
	if got, want := uniqueLocalPath("dir", "free", exists), filepath.Join("dir", "free"); got != want {
		t.Errorf("uniqueLocalPath = %q, want %q", got, want)
	}
}

func assertFile(t *testing.T, p, want string) {
	t.Helper()
	got, err := os.ReadFile(p)
	if err != nil {
		t.Fatalf("read %s: %v", p, err)
	}
	if string(got) != want {
		t.Errorf("%s = %d bytes, want %d", p, len(got), len(want))
	}
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

// unsafeLocalRels lists relative names that localPathFor must reject on this platform.
func unsafeLocalRels() []string {
	rels := []string{"../x", "a/../../x", "/abs", `a\b`}
	if runtime.GOOS == "windows" {
		rels = append(rels, "C:x")
	}
	return rels
}

func TestWriteTarTreeFollowsRecordedSize(t *testing.T) {
	dir := t.TempDir()
	grown := filepath.Join(dir, "grown.txt")
	shrunk := filepath.Join(dir, "shrunk.txt")
	must(t, os.WriteFile(grown, []byte("hello world"), 0o644))
	must(t, os.WriteFile(shrunk, []byte("ab"), 0o644))
	// The walk recorded 5 and 6 bytes; the files now hold 11 and 2.
	nodes := []treeNode{
		{Name: "pkg/grown.txt", Size: 5, Mode: 0o644, Src: grown},
		{Name: "pkg/shrunk.txt", Size: 6, Mode: 0o644, Src: shrunk},
	}

	var archive bytes.Buffer
	tw := tar.NewWriter(&archive)
	n, err := writeTarTree(context.Background(), tw, nodes, func(node treeNode) (io.ReadCloser, error) {
		return os.Open(node.Src)
	}, func(int64) {})
	if err != nil {
		t.Fatalf("writeTarTree: %v", err)
	}
	must(t, tw.Close())

	if n != 7 {
		t.Errorf("written = %d, want 7 (bytes actually read)", n)
	}
	got := readTarContents(t, &archive)
	want := map[string]string{
		"pkg/grown.txt":  "hello",
		"pkg/shrunk.txt": "ab\x00\x00\x00\x00",
	}
	for name, body := range want {
		if got[name] != body {
			t.Errorf("%s = %q, want %q", name, got[name], body)
		}
	}
}

// readTarContents reads every entry of an archive and returns its content by name.
func readTarContents(t *testing.T, r io.Reader) map[string]string {
	t.Helper()
	out := make(map[string]string)
	tr := tar.NewReader(r)
	for {
		hdr, err := tr.Next()
		if err == io.EOF {
			return out
		}
		if err != nil {
			t.Fatalf("read archive: %v", err)
		}
		body, err := io.ReadAll(tr)
		if err != nil {
			t.Fatalf("read %s: %v", hdr.Name, err)
		}
		out[hdr.Name] = string(body)
	}
}

func TestApplyExistingModes(t *testing.T) {
	nodes := []treeNode{
		{Name: "pkg", Dir: true, Mode: 0o755},
		{Name: "pkg/run.sh", Mode: 0o644},
		{Name: "pkg/new.txt", Mode: 0o644},
	}
	applyExistingModes(nodes, map[string]fs.FileMode{"pkg": 0o700, "pkg/run.sh": 0o755})
	want := []fs.FileMode{0o700, 0o755, 0o644}
	for i, n := range nodes {
		if n.Mode != want[i] {
			t.Errorf("%s mode = %o, want %o", n.Name, n.Mode, want[i])
		}
	}
}
