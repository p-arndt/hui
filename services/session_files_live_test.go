package services

import (
	"errors"
	"strings"
	"testing"

	"github.com/p-arndt/hop/pkg/sftpx"
)

const filesLiveAlias = "files-live"

// filesLiveSetup starts a test SSH server and connects a SessionService to it. The SFTP file
// system starts empty.
func filesLiveSetup(t *testing.T) (*SessionService, *testSSH) {
	t.Helper()
	srv := newTestSSH(t, filesLiveAlias)
	s, _, _ := connectTestSession(t, srv)
	return s, srv
}

// filesLiveWrite saves content to a remote file through the service and fails the test on error.
func filesLiveWrite(t *testing.T, s *SessionService, p, content string) {
	t.Helper()
	if err := s.WriteText(filesLiveAlias, p, content); err != nil {
		t.Fatalf("WriteText(%s): %v", p, err)
	}
}

// filesLiveMkdir creates a remote directory and fails the test on error.
func filesLiveMkdir(t *testing.T, s *SessionService, p string) {
	t.Helper()
	if err := s.Mkdir(filesLiveAlias, p); err != nil {
		t.Fatalf("Mkdir(%s): %v", p, err)
	}
}

// filesLiveNames lists the names in a remote directory, in the order ListDir returns them.
func filesLiveNames(t *testing.T, s *SessionService, dir string) []string {
	t.Helper()
	_, entries, err := s.ListDir(filesLiveAlias, dir)
	if err != nil {
		t.Fatalf("ListDir(%s): %v", dir, err)
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		names = append(names, e.Name)
	}
	return names
}

// filesLiveExists reports whether a remote path exists, by asking the service.
func filesLiveExists(t *testing.T, s *SessionService, p string) bool {
	t.Helper()
	dir, name := filesLiveSplit(p)
	got, err := s.Existing(filesLiveAlias, dir, []string{name})
	if err != nil {
		t.Fatalf("Existing(%s): %v", p, err)
	}
	return len(got) == 1
}

// filesLiveSplit splits an absolute POSIX path into its directory and base name.
func filesLiveSplit(p string) (string, string) {
	i := strings.LastIndex(p, "/")
	if i == 0 {
		return "/", p[1:]
	}
	return p[:i], p[i+1:]
}

func TestFilesLiveListDirSortsDirsFirstThenNameCaseInsensitive(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/proj")
	filesLiveWrite(t, s, "/proj/B.txt", "b")
	filesLiveWrite(t, s, "/proj/a.txt", "a")
	filesLiveMkdir(t, s, "/proj/zdir")
	filesLiveMkdir(t, s, "/proj/adir")

	dir, entries, err := s.ListDir(filesLiveAlias, "/proj")
	if err != nil {
		t.Fatalf("ListDir: %v", err)
	}
	if dir != "/proj" {
		t.Errorf("resolved dir = %q, want /proj", dir)
	}
	var got []string
	for _, e := range entries {
		got = append(got, e.Name)
	}
	want := []string{"adir", "zdir", "a.txt", "B.txt"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("order = %v, want %v", got, want)
	}
}

func TestFilesLiveListDirReportsFileFields(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/proj")
	filesLiveWrite(t, s, "/proj/data.txt", "hello") // 5 bytes
	filesLiveMkdir(t, s, "/proj/sub")

	_, entries, err := s.ListDir(filesLiveAlias, "/proj")
	if err != nil {
		t.Fatalf("ListDir: %v", err)
	}
	byName := map[string]FileEntry{}
	for _, e := range entries {
		byName[e.Name] = e
	}
	f, ok := byName["data.txt"]
	if !ok {
		t.Fatalf("data.txt missing from %v", entries)
	}
	if f.IsDir || f.Size != 5 {
		t.Errorf("data.txt = %+v, want file of size 5", f)
	}
	if f.Mode == "" {
		t.Error("data.txt has no mode string")
	}
	if f.ModTime == 0 {
		t.Error("data.txt has no modification time")
	}
	d, ok := byName["sub"]
	if !ok || !d.IsDir {
		t.Errorf("sub = %+v, want a directory", d)
	}
}

func TestFilesLiveListDirEmptyDirReturnsNoEntries(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/empty")
	_, entries, err := s.ListDir(filesLiveAlias, "/empty")
	if err != nil {
		t.Fatalf("ListDir: %v", err)
	}
	if len(entries) != 0 {
		t.Fatalf("entries = %v, want none", entries)
	}
}

func TestFilesLiveListDirEmptyPathResolvesToAbsoluteHome(t *testing.T) {
	s, _ := filesLiveSetup(t)
	dir, _, err := s.ListDir(filesLiveAlias, "")
	if err != nil {
		t.Fatalf("ListDir(home): %v", err)
	}
	if !strings.HasPrefix(dir, "/") {
		t.Fatalf("home = %q, want an absolute POSIX path", dir)
	}
}

func TestFilesLiveListDirMissingDirErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	if _, _, err := s.ListDir(filesLiveAlias, "/does/not/exist"); err == nil {
		t.Fatal("ListDir of a missing directory succeeded")
	}
}

func TestFilesLiveSftpClientIsCachedAcrossCalls(t *testing.T) {
	s, _ := filesLiveSetup(t)
	cached := func() *sftpx.Client {
		s.mu.Lock()
		defer s.mu.Unlock()
		return s.conns[filesLiveAlias].sftp
	}
	if cached() != nil {
		t.Fatal("SFTP client opened before first use")
	}
	if _, _, err := s.ListDir(filesLiveAlias, "/"); err != nil {
		t.Fatalf("ListDir: %v", err)
	}
	first := cached()
	if first == nil {
		t.Fatal("SFTP client not cached after ListDir")
	}
	if _, _, err := s.ListDir(filesLiveAlias, "/"); err != nil {
		t.Fatalf("second ListDir: %v", err)
	}
	if cached() != first {
		t.Fatal("second ListDir opened a new SFTP client instead of reusing the cached one")
	}
}

func TestFilesLiveOperationsFailAfterDisconnect(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveWrite(t, s, "/a.txt", "x")
	if err := s.Disconnect(filesLiveAlias); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}

	if _, _, err := s.ListDir(filesLiveAlias, "/"); err == nil {
		t.Error("ListDir after disconnect succeeded")
	}
	if _, err := s.ReadText(filesLiveAlias, "/a.txt"); err == nil {
		t.Error("ReadText after disconnect succeeded")
	}
	if err := s.WriteText(filesLiveAlias, "/a.txt", "y"); err == nil {
		t.Error("WriteText after disconnect succeeded")
	}
	if err := s.CreateFile(filesLiveAlias, "/b.txt"); err == nil {
		t.Error("CreateFile after disconnect succeeded")
	}
}

func TestFilesLiveWriteThenReadRoundTripsUTF8(t *testing.T) {
	s, _ := filesLiveSetup(t)
	const content = "grüße 日本語\nzweite Zeile\n"
	filesLiveWrite(t, s, "/note.txt", content)

	got, err := s.ReadText(filesLiveAlias, "/note.txt")
	if err != nil {
		t.Fatalf("ReadText: %v", err)
	}
	if got != content {
		t.Fatalf("ReadText = %q, want %q", got, content)
	}
}

func TestFilesLiveWriteTextReplacesExistingContent(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveWrite(t, s, "/f.txt", strings.Repeat("long content ", 50))
	filesLiveWrite(t, s, "/f.txt", "short")

	got, err := s.ReadText(filesLiveAlias, "/f.txt")
	if err != nil {
		t.Fatalf("ReadText: %v", err)
	}
	if got != "short" {
		t.Fatalf("after overwrite ReadText = %q, want %q (no leftover bytes)", got, "short")
	}
}

func TestFilesLiveWriteTextIntoMissingDirErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	if err := s.WriteText(filesLiveAlias, "/missing/dir/f.txt", "x"); err == nil {
		t.Fatal("WriteText into a missing directory succeeded")
	}
}

func TestFilesLiveReadTextMissingFileErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	if _, err := s.ReadText(filesLiveAlias, "/nope.txt"); err == nil {
		t.Fatal("ReadText of a missing file succeeded")
	}
}

func TestFilesLiveReadTextRejectsFolder(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/dir")
	_, err := s.ReadText(filesLiveAlias, "/dir")
	if err == nil || !strings.Contains(err.Error(), "folder") {
		t.Fatalf("ReadText(folder) = %v, want a folder error", err)
	}
}

func TestFilesLiveReadTextRejectsBinary(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveWrite(t, s, "/blob.bin", "PK\x00\x01 binary payload")
	if _, err := s.ReadText(filesLiveAlias, "/blob.bin"); !errors.Is(err, errBinary) {
		t.Fatalf("ReadText(binary) = %v, want errBinary", err)
	}
}

func TestFilesLiveReadTextSizeLimit(t *testing.T) {
	s, _ := filesLiveSetup(t)

	atLimit := strings.Repeat("a", maxPreviewSize)
	filesLiveWrite(t, s, "/at.txt", atLimit)
	got, err := s.ReadText(filesLiveAlias, "/at.txt")
	if err != nil {
		t.Fatalf("ReadText at the limit: %v", err)
	}
	if len(got) != maxPreviewSize {
		t.Fatalf("ReadText at the limit returned %d bytes", len(got))
	}

	filesLiveWrite(t, s, "/over.txt", atLimit+"a")
	if _, err := s.ReadText(filesLiveAlias, "/over.txt"); !errors.Is(err, errPreviewTooBig) {
		t.Fatalf("ReadText one byte over the limit = %v, want errPreviewTooBig", err)
	}
}

func TestFilesLiveReadTailSmallFileIsWhole(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveWrite(t, s, "/app.log", "first\nsecond\n")

	tail, err := s.ReadTail(filesLiveAlias, "/app.log")
	if err != nil {
		t.Fatalf("ReadTail: %v", err)
	}
	if tail.Truncated || tail.Text != "first\nsecond\n" {
		t.Fatalf("ReadTail = %+v, want the whole file untruncated", tail)
	}
}

func TestFilesLiveReadTailLargeFileKeepsEndOnWholeLines(t *testing.T) {
	s, _ := filesLiveSetup(t)
	var b strings.Builder
	for i := 0; b.Len() < 2*maxPreviewSize; i++ {
		b.WriteString("line ")
		b.WriteString(strings.Repeat("x", i%7))
		b.WriteString("\n")
	}
	content := b.String()
	last := content[strings.LastIndex(strings.TrimSuffix(content, "\n"), "\n")+1:]
	filesLiveWrite(t, s, "/big.log", content)

	tail, err := s.ReadTail(filesLiveAlias, "/big.log")
	if err != nil {
		t.Fatalf("ReadTail: %v", err)
	}
	if !tail.Truncated {
		t.Fatal("large file not marked truncated")
	}
	if len(tail.Text) > maxPreviewSize {
		t.Fatalf("tail is %d bytes, over the %d limit", len(tail.Text), maxPreviewSize)
	}
	if !strings.HasSuffix(content, tail.Text) {
		t.Fatal("tail is not a suffix of the file")
	}
	if !strings.HasPrefix(tail.Text, "line ") {
		t.Fatalf("tail starts mid-line: %.20q", tail.Text)
	}
	if !strings.HasSuffix(tail.Text, last) {
		t.Fatalf("tail does not end with the last line %q", last)
	}
}

func TestFilesLiveReadTailLargeBinaryRejected(t *testing.T) {
	s, _ := filesLiveSetup(t)
	data := make([]byte, 2*maxPreviewSize)
	for i := range data {
		data[i] = 'a'
	}
	data[100] = 0 // NUL in the first bytes: an image or archive, not a log
	filesLiveWrite(t, s, "/image.bin", string(data))

	if _, err := s.ReadTail(filesLiveAlias, "/image.bin"); !errors.Is(err, errBinary) {
		t.Fatalf("ReadTail(large binary) = %v, want errBinary", err)
	}
}

func TestFilesLiveReadTailMissingFileErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	if _, err := s.ReadTail(filesLiveAlias, "/nope.log"); err == nil {
		t.Fatal("ReadTail of a missing file succeeded")
	}
}

func TestFilesLiveCreateFileMakesEmptyFile(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/d")
	if err := s.CreateFile(filesLiveAlias, "/d/new.txt"); err != nil {
		t.Fatalf("CreateFile: %v", err)
	}
	_, entries, err := s.ListDir(filesLiveAlias, "/d")
	if err != nil {
		t.Fatalf("ListDir: %v", err)
	}
	if len(entries) != 1 || entries[0].Name != "new.txt" || entries[0].IsDir || entries[0].Size != 0 {
		t.Fatalf("entries = %+v, want one empty file new.txt", entries)
	}
}

func TestFilesLiveCreateFileRefusesExisting(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveWrite(t, s, "/keep.txt", "precious")

	if err := s.CreateFile(filesLiveAlias, "/keep.txt"); err == nil {
		t.Fatal("CreateFile over an existing file succeeded")
	}
	got, err := s.ReadText(filesLiveAlias, "/keep.txt")
	if err != nil || got != "precious" {
		t.Fatalf("existing file after refused create = %q, %v; want untouched", got, err)
	}
}

func TestFilesLiveCreateFileRefusesExistingDir(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/dir")
	if err := s.CreateFile(filesLiveAlias, "/dir"); err == nil {
		t.Fatal("CreateFile over an existing directory succeeded")
	}
}

func TestFilesLiveCreateFileMissingParentErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	if err := s.CreateFile(filesLiveAlias, "/no/parent/f.txt"); err == nil {
		t.Fatal("CreateFile with a missing parent succeeded")
	}
}

func TestFilesLiveRemoveFile(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveWrite(t, s, "/gone.txt", "x")
	if err := s.Remove(filesLiveAlias, "/gone.txt", false); err != nil {
		t.Fatalf("Remove: %v", err)
	}
	if filesLiveExists(t, s, "/gone.txt") {
		t.Fatal("file still exists after Remove")
	}
}

func TestFilesLiveRemoveMissingErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	if err := s.Remove(filesLiveAlias, "/nope", false); err == nil {
		t.Fatal("Remove of a missing path succeeded")
	}
	if err := s.Remove(filesLiveAlias, "/nope", true); err == nil {
		t.Fatal("recursive Remove of a missing path succeeded")
	}
}

func TestFilesLiveRemoveEmptyDirNonRecursive(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/empty")
	if err := s.Remove(filesLiveAlias, "/empty", false); err != nil {
		t.Fatalf("Remove(empty dir): %v", err)
	}
	if filesLiveExists(t, s, "/empty") {
		t.Fatal("empty directory still exists")
	}
}

func TestFilesLiveRemoveNonEmptyDirNonRecursiveKeepsContents(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/full")
	filesLiveWrite(t, s, "/full/keep.txt", "data")

	if err := s.Remove(filesLiveAlias, "/full", false); err == nil {
		t.Fatal("Remove(non-empty dir, non-recursive) succeeded")
	}
	if got, rerr := s.ReadText(filesLiveAlias, "/full/keep.txt"); rerr != nil || got != "data" {
		t.Fatalf("contents of refused non-empty dir changed: %q, %v", got, rerr)
	}
}

func TestFilesLiveRemoveRecursiveDeletesTree(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/tree")
	filesLiveMkdir(t, s, "/tree/inner")
	filesLiveWrite(t, s, "/tree/inner/deep.txt", "deep")
	filesLiveWrite(t, s, "/tree/top.txt", "top")
	filesLiveWrite(t, s, "/sibling.txt", "keep me")

	if err := s.Remove(filesLiveAlias, "/tree", true); err != nil {
		t.Fatalf("recursive Remove: %v", err)
	}
	if filesLiveExists(t, s, "/tree") {
		t.Fatal("tree still exists after recursive Remove")
	}
	if got, err := s.ReadText(filesLiveAlias, "/sibling.txt"); err != nil || got != "keep me" {
		t.Fatalf("sibling damaged by recursive Remove: %q, %v", got, err)
	}
}

func TestFilesLiveExistingReturnsOnlyPresentNames(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/dst")
	filesLiveWrite(t, s, "/dst/a.txt", "a")
	filesLiveMkdir(t, s, "/dst/b")

	got, err := s.Existing(filesLiveAlias, "/dst", []string{"c.txt", "a.txt", "b", "d"})
	if err != nil {
		t.Fatalf("Existing: %v", err)
	}
	if strings.Join(got, ",") != "a.txt,b" {
		t.Fatalf("Existing = %v, want [a.txt b] in the order given", got)
	}
}

func TestFilesLiveExistingNoNamesOrMissingDir(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/dst")
	if got, err := s.Existing(filesLiveAlias, "/dst", nil); err != nil || len(got) != 0 {
		t.Errorf("Existing(no names) = %v, %v", got, err)
	}
	if got, err := s.Existing(filesLiveAlias, "/nowhere", []string{"x"}); err != nil || len(got) != 0 {
		t.Errorf("Existing(missing dir) = %v, %v; want no names and no error", got, err)
	}
}

func TestFilesLiveMoveFileIntoDirectory(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/src")
	filesLiveMkdir(t, s, "/dst")
	filesLiveWrite(t, s, "/src/a.txt", "payload")

	got, err := s.Move(filesLiveAlias, "/src/a.txt", "/dst", false)
	if err != nil {
		t.Fatalf("Move: %v", err)
	}
	if got != "/dst/a.txt" {
		t.Fatalf("Move returned %q, want /dst/a.txt", got)
	}
	if filesLiveExists(t, s, "/src/a.txt") {
		t.Error("source still exists after Move")
	}
	if content, err := s.ReadText(filesLiveAlias, "/dst/a.txt"); err != nil || content != "payload" {
		t.Errorf("moved content = %q, %v", content, err)
	}
}

func TestFilesLiveMoveFolderKeepsChildren(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/src")
	filesLiveMkdir(t, s, "/src/pack")
	filesLiveWrite(t, s, "/src/pack/inner.txt", "inner")
	filesLiveMkdir(t, s, "/dst")

	if _, err := s.Move(filesLiveAlias, "/src/pack", "/dst", false); err != nil {
		t.Fatalf("Move(folder): %v", err)
	}
	if content, err := s.ReadText(filesLiveAlias, "/dst/pack/inner.txt"); err != nil || content != "inner" {
		t.Fatalf("child after folder move = %q, %v", content, err)
	}
	if filesLiveExists(t, s, "/src/pack") {
		t.Error("source folder still exists")
	}
}

func TestFilesLiveMoveRefusesExistingDestinationWithoutOverwrite(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/src")
	filesLiveMkdir(t, s, "/dst")
	filesLiveWrite(t, s, "/src/a.txt", "new")
	filesLiveWrite(t, s, "/dst/a.txt", "old")

	if _, err := s.Move(filesLiveAlias, "/src/a.txt", "/dst", false); err == nil {
		t.Fatal("Move over an existing destination without overwrite succeeded")
	}
	if c, _ := s.ReadText(filesLiveAlias, "/src/a.txt"); c != "new" {
		t.Errorf("source changed after refused move: %q", c)
	}
	if c, _ := s.ReadText(filesLiveAlias, "/dst/a.txt"); c != "old" {
		t.Errorf("destination changed after refused move: %q", c)
	}
}

func TestFilesLiveMoveOverwriteReplacesAndLeavesNoBackup(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/src")
	filesLiveMkdir(t, s, "/dst")
	filesLiveWrite(t, s, "/src/a.txt", "new")
	filesLiveWrite(t, s, "/dst/a.txt", "old")

	if _, err := s.Move(filesLiveAlias, "/src/a.txt", "/dst", true); err != nil {
		t.Fatalf("Move(overwrite): %v", err)
	}
	if c, err := s.ReadText(filesLiveAlias, "/dst/a.txt"); err != nil || c != "new" {
		t.Fatalf("destination after overwrite = %q, %v; want new", c, err)
	}
	for _, name := range filesLiveNames(t, s, "/dst") {
		if strings.Contains(name, "hui-replaced") {
			t.Fatalf("backup %q left behind in /dst", name)
		}
	}
}

func TestFilesLiveMoveRefusesIntoOwnSubtreeAndOntoSelf(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/d")
	filesLiveMkdir(t, s, "/d/sub")
	filesLiveWrite(t, s, "/d/f.txt", "f")

	if _, err := s.Move(filesLiveAlias, "/d", "/d/sub", false); err == nil {
		t.Error("moving a folder into its own subtree succeeded")
	}
	if _, err := s.Move(filesLiveAlias, "/d/f.txt", "/d", true); err == nil {
		t.Error("moving a file onto itself succeeded with overwrite")
	}
	// Neither refusal may have removed anything.
	if c, err := s.ReadText(filesLiveAlias, "/d/f.txt"); err != nil || c != "f" {
		t.Fatalf("file damaged by refused move: %q, %v", c, err)
	}
	if !filesLiveExists(t, s, "/d/sub") {
		t.Fatal("subfolder removed by refused move")
	}
}

func TestFilesLiveMoveMissingSourceErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	filesLiveMkdir(t, s, "/dst")
	if _, err := s.Move(filesLiveAlias, "/nope.txt", "/dst", true); err == nil {
		t.Fatal("Move of a missing source succeeded")
	}
}

func TestFilesLiveMoveUnconnectedAliasErrors(t *testing.T) {
	s, _ := filesLiveSetup(t)
	if err := s.Disconnect(filesLiveAlias); err != nil {
		t.Fatalf("Disconnect: %v", err)
	}
	if _, err := s.Move(filesLiveAlias, "/a", "/b", false); err == nil {
		t.Error("Move after disconnect succeeded")
	}
	if _, err := s.Existing(filesLiveAlias, "/", []string{"a"}); err == nil {
		t.Error("Existing after disconnect succeeded")
	}
	if err := s.Remove(filesLiveAlias, "/a", false); err == nil {
		t.Error("Remove after disconnect succeeded")
	}
}
