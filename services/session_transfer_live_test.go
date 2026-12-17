package services

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

// xferLiveData returns n deterministic bytes that are not a short repeating pattern.
func xferLiveData(n int) []byte {
	b := make([]byte, n)
	for i := range b {
		b[i] = byte(i*7 + i/251)
	}
	return b
}

// xferLiveWrite seeds remote files (and their parent folders) through the service.
func xferLiveWrite(t *testing.T, s *SessionService, alias string, files map[string]string) {
	t.Helper()
	for p, body := range files {
		must(t, s.Mkdir(alias, path.Dir(p)))
		must(t, s.WriteText(alias, p, body))
	}
}

// xferLiveRead returns a remote file's content over the service's SFTP client.
func xferLiveRead(s *SessionService, alias, p string) (string, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return "", err
	}
	r, _, err := sc.Open(p)
	if err != nil {
		return "", err
	}
	defer r.Close()
	b, err := io.ReadAll(r)
	return string(b), err
}

// xferLiveExists reports whether a remote path exists.
func xferLiveExists(s *SessionService, alias, p string) bool {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return false
	}
	_, err = sc.Stat(p)
	return err == nil
}

// xferLiveIsDir reports whether a remote path is an existing folder.
func xferLiveIsDir(s *SessionService, alias, p string) bool {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return false
	}
	info, err := sc.Stat(p)
	return err == nil && info.IsDir
}

// xferLiveNames lists the names directly inside a remote folder, sorted.
func xferLiveNames(t *testing.T, s *SessionService, alias, dir string) []string {
	t.Helper()
	sc, err := s.sftpFor(alias)
	if err != nil {
		t.Fatal(err)
	}
	entries, err := sc.List(dir)
	if err != nil {
		t.Fatalf("list %s: %v", dir, err)
	}
	var names []string
	for _, e := range entries {
		names = append(names, e.Name)
	}
	sort.Strings(names)
	return names
}

// xferLiveMustRead fails unless the remote file holds exactly want.
func xferLiveMustRead(t *testing.T, s *SessionService, alias, p, want string) {
	t.Helper()
	got, err := xferLiveRead(s, alias, p)
	if err != nil {
		t.Fatalf("read %s: %v", p, err)
	}
	if got != want {
		t.Errorf("%s = %d bytes %q, want %d bytes", p, len(got), xferLiveTrunc(got), len(want))
	}
}

func xferLiveTrunc(s string) string {
	if len(s) > 40 {
		return s[:40] + "..."
	}
	return s
}

// xferLiveFinished returns the final transfer events, and checks along the way that each
// transfer's progress never goes backwards.
func xferLiveFinished(t *testing.T, log *eventLog) []Transfer {
	t.Helper()
	last := map[string]int64{}
	var out []Transfer
	for _, e := range log.All() {
		tr, ok := e.Data.(Transfer)
		if e.Name != EventTransfer || !ok {
			continue
		}
		if tr.Done < last[tr.ID] {
			t.Errorf("transfer %s progress went back: %d after %d", tr.Name, tr.Done, last[tr.ID])
		}
		last[tr.ID] = tr.Done
		if tr.Finished {
			out = append(out, tr)
		}
	}
	return out
}

// xferLiveCancelOnFirstByte cancels every transfer as soon as it reports progress, so the
// cancel lands in the middle of the copy and not before it.
func xferLiveCancelOnFirstByte(s *SessionService, log *eventLog) {
	s.emit = func(name string, data any) {
		log.add(name, data)
		if tr, ok := data.(Transfer); ok && name == EventTransfer && !tr.Finished && tr.Done > 0 {
			s.CancelTransfer(tr.ID)
		}
	}
}

// xferLiveConnectAll connects a SessionService to every server, trusting their host keys.
func xferLiveConnectAll(t *testing.T, srvs ...*testSSH) (*SessionService, *eventLog) {
	t.Helper()
	st := newTestStore(t)
	for _, srv := range srvs {
		if _, err := st.Add(srv.Host); err != nil {
			t.Fatalf("add host %s: %v", srv.Host.Alias, err)
		}
	}
	log := &eventLog{}
	s := newSessionService(st, log.add)
	t.Cleanup(func() { _ = s.ServiceShutdown() })
	for _, srv := range srvs {
		alias := srv.Host.Alias
		r, err := s.Connect(alias)
		if err != nil {
			t.Fatalf("Connect %s: %v", alias, err)
		}
		if r.Kind == "hostkey" {
			r, err = s.ConnectTrusting(alias, r.Fingerprint)
			if err != nil {
				t.Fatalf("ConnectTrusting %s: %v", alias, err)
			}
		}
		if r.Kind != "ok" {
			t.Fatalf("connect %s: result %q, want ok", alias, r.Kind)
		}
	}
	return s, log
}

func TestTransferLiveUploadFileArrives(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	must(t, s.Mkdir("box", "/in"))
	local := filepath.Join(t.TempDir(), "report.bin")
	data := xferLiveData(200 * 1024)
	must(t, os.WriteFile(local, data, 0o644))

	n, err := s.UploadPaths("box", "/in", []string{local})
	if err != nil || n != 1 {
		t.Fatalf("UploadPaths = %d, %v; want 1, nil", n, err)
	}
	xferLiveMustRead(t, s, "box", "/in/report.bin", string(data))

	done := xferLiveFinished(t, log)
	if len(done) != 1 {
		t.Fatalf("finished transfers = %d, want 1", len(done))
	}
	f := done[0]
	if f.Direction != "upload" || f.Name != "report.bin" || f.Alias != "box" || f.Error != "" {
		t.Errorf("final event = %+v", f)
	}
	if f.Total != int64(len(data)) || f.Done != int64(len(data)) {
		t.Errorf("final Done/Total = %d/%d, want %d", f.Done, f.Total, len(data))
	}
}

func TestTransferLiveUploadMissingLocalFileReportsError(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	must(t, s.Mkdir("box", "/in"))

	n, err := s.UploadPaths("box", "/in", []string{filepath.Join(t.TempDir(), "nope.txt")})
	if err == nil || n != 0 {
		t.Fatalf("UploadPaths = %d, %v; want 0 and an error", n, err)
	}
	done := xferLiveFinished(t, log)
	if len(done) != 1 || done[0].Error == "" {
		t.Fatalf("finished events = %+v, want one with Error set", done)
	}
	if names := xferLiveNames(t, s, "box", "/in"); len(names) != 0 {
		t.Errorf("remote folder got %v, want nothing", names)
	}
}

func TestTransferLiveUploadFolderTreeArrives(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	must(t, s.Mkdir("box", "/in"))

	root := filepath.Join(t.TempDir(), "proj")
	must(t, os.MkdirAll(filepath.Join(root, "sub", "deeper"), 0o755))
	must(t, os.MkdirAll(filepath.Join(root, "empty"), 0o755))
	must(t, os.WriteFile(filepath.Join(root, "a.txt"), []byte("alpha"), 0o644))
	big := xferLiveData(150000)
	must(t, os.WriteFile(filepath.Join(root, "sub", "deeper", "b.bin"), big, 0o644))

	n, err := s.UploadPaths("box", "/in", []string{root})
	if err != nil || n != 1 {
		t.Fatalf("UploadPaths = %d, %v; want 1, nil", n, err)
	}
	xferLiveMustRead(t, s, "box", "/in/proj/a.txt", "alpha")
	xferLiveMustRead(t, s, "box", "/in/proj/sub/deeper/b.bin", string(big))
	if !xferLiveIsDir(s, "box", "/in/proj/empty") {
		t.Error("empty folder was not created")
	}
	if xferLiveExists(s, "box", "/in/proj/proj") {
		t.Error("top folder was nested a second time")
	}

	done := xferLiveFinished(t, log)
	want := int64(len("alpha") + len(big))
	if len(done) != 1 || done[0].Error != "" || done[0].Done != want || done[0].Total != want {
		t.Errorf("finished events = %+v, want one ok with Done/Total %d", done, want)
	}
}

func TestTransferLiveUploadFolderMergesIntoExisting(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{
		"/in/proj/a.txt":    "old and much longer than the new one",
		"/in/proj/keep.txt": "keep",
	})

	root := filepath.Join(t.TempDir(), "proj")
	must(t, os.MkdirAll(root, 0o755))
	must(t, os.WriteFile(filepath.Join(root, "a.txt"), []byte("new"), 0o644))

	if _, err := s.UploadPaths("box", "/in", []string{root}); err != nil {
		t.Fatalf("UploadPaths: %v", err)
	}
	xferLiveMustRead(t, s, "box", "/in/proj/keep.txt", "keep")
	xferLiveMustRead(t, s, "box", "/in/proj/a.txt", "new")
}

func TestTransferLiveUploadFileReplacesLongerRemote(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/in/f.txt": "a much longer old body"})
	local := filepath.Join(t.TempDir(), "f.txt")
	must(t, os.WriteFile(local, []byte("short"), 0o644))

	if _, err := s.UploadPaths("box", "/in", []string{local}); err != nil {
		t.Fatalf("UploadPaths: %v", err)
	}
	xferLiveMustRead(t, s, "box", "/in/f.txt", "short")
}

func TestTransferLiveUploadToMissingRemoteFolderFails(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	local := filepath.Join(t.TempDir(), "f.txt")
	must(t, os.WriteFile(local, []byte("x"), 0o644))

	if _, err := s.UploadPaths("box", "/nope", []string{local}); err == nil {
		t.Fatal("UploadPaths into a missing folder succeeded")
	}
	if xferLiveExists(s, "box", "/nope") {
		t.Error("missing folder was created")
	}
	done := xferLiveFinished(t, log)
	if len(done) != 1 || done[0].Error == "" {
		t.Errorf("finished events = %+v, want one with Error set", done)
	}
}

// Some entries fail, others succeed: the count is of the successful ones, and each failure is
// reported on its own transfer event.
func TestTransferLiveUploadMixedBatchReportsEachEntry(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	must(t, s.Mkdir("box", "/in"))
	dir := t.TempDir()
	good := filepath.Join(dir, "good.txt")
	must(t, os.WriteFile(good, []byte("good"), 0o644))
	folder := filepath.Join(dir, "folder")
	must(t, os.MkdirAll(folder, 0o755))
	must(t, os.WriteFile(filepath.Join(folder, "inner.txt"), []byte("inner"), 0o644))
	missing := filepath.Join(dir, "missing.txt")

	n, _ := s.UploadPaths("box", "/in", []string{good, missing, folder})
	if n != 2 {
		t.Errorf("UploadPaths count = %d, want 2", n)
	}
	xferLiveMustRead(t, s, "box", "/in/good.txt", "good")
	xferLiveMustRead(t, s, "box", "/in/folder/inner.txt", "inner")

	errored := 0
	for _, f := range xferLiveFinished(t, log) {
		if f.Error != "" {
			errored++
		}
	}
	if errored != 1 {
		t.Errorf("transfers with Error = %d, want 1 (the missing file)", errored)
	}
}

func TestTransferLiveUploadCancelRemovesPartialFile(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	must(t, s.Mkdir("box", "/in"))
	local := filepath.Join(t.TempDir(), "big.bin")
	must(t, os.WriteFile(local, xferLiveData(4<<20), 0o644))
	xferLiveCancelOnFirstByte(s, log)

	n, err := s.UploadPaths("box", "/in", []string{local})
	if err == nil || n != 0 {
		t.Fatalf("UploadPaths = %d, %v; want 0 and an error", n, err)
	}
	done := xferLiveFinished(t, log)
	if len(done) != 1 || done[0].Error != errCancelled.Error() {
		t.Fatalf("finished events = %+v, want one with Error %q", done, errCancelled.Error())
	}
	if xferLiveExists(s, "box", "/in/big.bin") {
		t.Error("partial file was left behind")
	}
}

func TestTransferLiveUploadFolderCancelRemovesNewFolder(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	must(t, s.Mkdir("box", "/in"))
	root := filepath.Join(t.TempDir(), "proj")
	must(t, os.MkdirAll(root, 0o755))
	must(t, os.WriteFile(filepath.Join(root, "big.bin"), xferLiveData(4<<20), 0o644))
	xferLiveCancelOnFirstByte(s, log)

	if _, err := s.UploadPaths("box", "/in", []string{root}); err == nil {
		t.Fatal("cancelled folder upload returned nil")
	}
	if xferLiveExists(s, "box", "/in/proj") {
		t.Error("cancelled upload left its new folder behind")
	}
	done := xferLiveFinished(t, log)
	if len(done) != 1 || done[0].Error != errCancelled.Error() {
		t.Errorf("finished events = %+v, want one with Error %q", done, errCancelled.Error())
	}
}

func TestTransferLiveCancelTransferStopsOnlyItsTransfer(t *testing.T) {
	s := newSessionService(newTestStore(t), nil)
	ctxA, releaseA := s.beginTransfer("a")
	ctxB, releaseB := s.beginTransfer("b")
	defer releaseB()

	s.CancelTransfer("unknown")
	if ctxA.Err() != nil || ctxB.Err() != nil {
		t.Fatal("cancelling an unknown ID cancelled a transfer")
	}
	s.CancelTransfer("a")
	if ctxA.Err() == nil {
		t.Error("transfer a was not cancelled")
	}
	if ctxB.Err() != nil {
		t.Error("transfer b was cancelled by a's ID")
	}
	releaseA()
	s.CancelTransfer("a") // after release the ID is gone: a no-op, not a panic
}

func TestTransferLiveFetchRemoteFolderSFTP(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/a.txt": "A", "/src/pkg/sub/b.txt": "BB"})
	must(t, s.Mkdir("box", "/src/pkg/sub/empty"))
	sc, err := s.sftpFor("box")
	must(t, err)

	dstRoot := t.TempDir()
	tr := Transfer{ID: "f1", Alias: "box", Direction: "download", Name: "pkg"}
	ctx, release := s.beginTransfer(tr.ID)
	defer release()
	n, err := s.fetchRemoteFolder(ctx, "box", sc, tr, "/src/pkg", dstRoot)
	if err != nil {
		t.Fatalf("fetchRemoteFolder: %v", err)
	}
	if n != 3 {
		t.Errorf("bytes = %d, want 3", n)
	}
	assertFile(t, filepath.Join(dstRoot, "a.txt"), "A")
	assertFile(t, filepath.Join(dstRoot, "sub", "b.txt"), "BB")
	if info, err := os.Stat(filepath.Join(dstRoot, "sub", "empty")); err != nil || !info.IsDir() {
		t.Errorf("empty folder not created: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dstRoot, "pkg")); err == nil {
		t.Error("top folder was not dropped")
	}
}

func TestTransferLiveFetchRemoteFolderCancelMidFile(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/big.bin": string(xferLiveData(1 << 20))})
	sc, err := s.sftpFor("box")
	must(t, err)

	dstRoot := t.TempDir()
	tr := Transfer{ID: "f2", Alias: "box", Direction: "download", Name: "pkg"}
	ctx, release := s.beginTransfer(tr.ID)
	defer release()
	xferLiveCancelOnFirstByte(s, log)

	if _, err := s.fetchRemoteFolder(ctx, "box", sc, tr, "/src/pkg", dstRoot); !errors.Is(err, context.Canceled) {
		t.Fatalf("fetchRemoteFolder err = %v, want context.Canceled", err)
	}
	info, err := os.Stat(filepath.Join(dstRoot, "big.bin"))
	if err == nil && info.Size() >= 1<<20 {
		t.Error("cancelled download still wrote the whole file")
	}
}

func TestTransferLiveWriteArchiveFromSFTP(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/a.txt": "A", "/src/pkg/sub/b.txt": "BB"})
	must(t, s.Mkdir("box", "/src/pkg/sub/empty"))
	sc, err := s.sftpFor("box")
	must(t, err)

	var buf bytes.Buffer
	tr := Transfer{ID: "arc", Alias: "box", Direction: "download", Name: "pkg.tar.gz"}
	n, err := s.writeArchive(context.Background(), "box", sc, tr, "/src/pkg", "pkg", &buf)
	if err != nil {
		t.Fatalf("writeArchive: %v", err)
	}
	if n != 3 {
		t.Errorf("bytes = %d, want 3", n)
	}
	gz, err := gzip.NewReader(&buf)
	if err != nil {
		t.Fatalf("gzip: %v", err)
	}
	got := readTarContents(t, gz)
	for name, body := range map[string]string{"pkg/a.txt": "A", "pkg/sub/b.txt": "BB"} {
		if got[name] != body {
			t.Errorf("archive %s = %q, want %q", name, got[name], body)
		}
	}
	foundEmpty := false
	for name := range got {
		if strings.TrimSuffix(name, "/") == "pkg/sub/empty" {
			foundEmpty = true
		}
	}
	if !foundEmpty {
		t.Errorf("empty folder missing from archive: %v", got)
	}
}

func TestTransferLiveCopyFileWithinHost(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/a.txt": "alpha"})
	must(t, s.Mkdir("box", "/dst"))

	dst, err := s.Copy("box", "/src/a.txt", "box", "/dst", false)
	if err != nil {
		t.Fatalf("Copy: %v", err)
	}
	if dst != "/dst/a.txt" {
		t.Errorf("Copy returned %q, want /dst/a.txt", dst)
	}
	xferLiveMustRead(t, s, "box", "/dst/a.txt", "alpha")
	xferLiveMustRead(t, s, "box", "/src/a.txt", "alpha")

	done := xferLiveFinished(t, log)
	if len(done) != 1 || done[0].Direction != "copy" || done[0].Error != "" || done[0].Total != 5 || done[0].Done != 5 {
		t.Errorf("finished events = %+v", done)
	}
}

func TestTransferLiveCopyFolderWithinHostKeepsTree(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/a.txt": "A", "/src/pkg/sub/b.txt": "BB"})
	must(t, s.Mkdir("box", "/src/pkg/sub/empty"))
	must(t, s.Mkdir("box", "/dst"))

	dst, err := s.Copy("box", "/src/pkg", "box", "/dst", false)
	if err != nil {
		t.Fatalf("Copy: %v", err)
	}
	if dst != "/dst/pkg" {
		t.Errorf("Copy returned %q, want /dst/pkg", dst)
	}
	xferLiveMustRead(t, s, "box", "/dst/pkg/a.txt", "A")
	xferLiveMustRead(t, s, "box", "/dst/pkg/sub/b.txt", "BB")
	if !xferLiveIsDir(s, "box", "/dst/pkg/sub/empty") {
		t.Error("empty folder not copied")
	}
	xferLiveMustRead(t, s, "box", "/src/pkg/sub/b.txt", "BB")
	if names := xferLiveNames(t, s, "box", "/dst"); strings.Join(names, ",") != "pkg" {
		t.Errorf("/dst holds %v, want only pkg (no staging folder left)", names)
	}
}

func TestTransferLiveCopyNameClashGetsFreeName(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/a.txt": "A", "/dst/pkg/old.txt": "old"})

	dst, err := s.Copy("box", "/src/pkg", "box", "/dst", false)
	if err != nil {
		t.Fatalf("Copy: %v", err)
	}
	if dst != "/dst/pkg (1)" {
		t.Errorf("Copy returned %q, want /dst/pkg (1)", dst)
	}
	xferLiveMustRead(t, s, "box", "/dst/pkg/old.txt", "old")
	xferLiveMustRead(t, s, "box", "/dst/pkg (1)/a.txt", "A")
}

func TestTransferLiveCopyOverwriteReplacesEntry(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/a.txt": "A", "/dst/pkg/old.txt": "old"})

	dst, err := s.Copy("box", "/src/pkg", "box", "/dst", true)
	if err != nil {
		t.Fatalf("Copy: %v", err)
	}
	if dst != "/dst/pkg" {
		t.Errorf("Copy returned %q, want /dst/pkg", dst)
	}
	if xferLiveExists(s, "box", "/dst/pkg/old.txt") {
		t.Error("replaced folder kept its old content")
	}
	xferLiveMustRead(t, s, "box", "/dst/pkg/a.txt", "A")
	if names := xferLiveNames(t, s, "box", "/dst"); strings.Join(names, ",") != "pkg" {
		t.Errorf("/dst holds %v, want only pkg (no backup left)", names)
	}
}

func TestTransferLiveCopyFolderIntoItselfRefused(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/a.txt": "A", "/src/pkg/sub/b.txt": "BB"})

	if _, err := s.Copy("box", "/src/pkg", "box", "/src/pkg/sub", false); err == nil {
		t.Fatal("copying a folder into itself succeeded")
	}
	if xferLiveExists(s, "box", "/src/pkg/sub/pkg") {
		t.Error("refused copy still created files")
	}
	if n := len(xferLiveFinished(t, log)); n != 0 {
		t.Errorf("refused copy emitted %d finished transfers, want 0", n)
	}
}

func TestTransferLiveCopyIntoOwnParentGetsCopyName(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, _ := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/pkg/a.txt": "A", "/src/f.txt": "F"})

	dst, err := s.Copy("box", "/src/pkg", "box", "/src", false)
	if err != nil {
		t.Fatalf("Copy folder onto itself: %v", err)
	}
	if dst != "/src/pkg (1)" {
		t.Errorf("folder copy returned %q, want /src/pkg (1)", dst)
	}
	xferLiveMustRead(t, s, "box", "/src/pkg (1)/a.txt", "A")

	dst, err = s.Copy("box", "/src/f.txt", "box", "/src", false)
	if err != nil {
		t.Fatalf("Copy file onto itself: %v", err)
	}
	if dst != "/src/f (1).txt" {
		t.Errorf("file copy returned %q, want /src/f (1).txt", dst)
	}
	xferLiveMustRead(t, s, "box", "/src/f (1).txt", "F")
	xferLiveMustRead(t, s, "box", "/src/f.txt", "F")
}

func TestTransferLiveCopyCancelLeavesNothing(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	xferLiveWrite(t, s, "box", map[string]string{"/src/big.bin": string(xferLiveData(1 << 20))})
	must(t, s.Mkdir("box", "/dst"))
	xferLiveCancelOnFirstByte(s, log)

	dst, err := s.Copy("box", "/src/big.bin", "box", "/dst", false)
	if err == nil || dst != "" {
		t.Fatalf("Copy = %q, %v; want \"\" and an error", dst, err)
	}
	if names := xferLiveNames(t, s, "box", "/dst"); len(names) != 0 {
		t.Errorf("cancelled copy left %v in /dst", names)
	}
	done := xferLiveFinished(t, log)
	if len(done) != 1 || done[0].Error != errCancelled.Error() {
		t.Errorf("finished events = %+v, want one with Error %q", done, errCancelled.Error())
	}
}

func TestTransferLiveCopyMissingSourceFails(t *testing.T) {
	srv := newTestSSH(t, "box")
	s, _, log := connectTestSession(t, srv)
	must(t, s.Mkdir("box", "/dst"))

	if _, err := s.Copy("box", "/src/none", "box", "/dst", false); err == nil {
		t.Fatal("copy of a missing source succeeded")
	}
	if names := xferLiveNames(t, s, "box", "/dst"); len(names) != 0 {
		t.Errorf("/dst holds %v after a failed copy", names)
	}
	if n := len(xferLiveFinished(t, log)); n != 0 {
		t.Errorf("missing source emitted %d finished transfers, want 0", n)
	}
}

// xferLiveTwoHosts connects "src" and "dst" as two servers on one SessionService.
func xferLiveTwoHosts(t *testing.T) (*SessionService, *eventLog) {
	t.Helper()
	a := newTestSSH(t, "src")
	b := newTestSSH(t, "dst")
	return xferLiveConnectAll(t, a, b)
}

func TestTransferLiveCopyBetweenHostsFolder(t *testing.T) {
	s, log := xferLiveTwoHosts(t)
	xferLiveWrite(t, s, "src", map[string]string{"/pkg/a.txt": "A", "/pkg/sub/b.txt": "BB"})
	must(t, s.Mkdir("src", "/pkg/sub/empty"))
	must(t, s.Mkdir("dst", "/in"))

	dst, err := s.Copy("src", "/pkg", "dst", "/in", false)
	if err != nil {
		t.Fatalf("Copy across hosts: %v", err)
	}
	if dst != "/in/pkg" {
		t.Errorf("Copy returned %q, want /in/pkg", dst)
	}
	xferLiveMustRead(t, s, "dst", "/in/pkg/a.txt", "A")
	xferLiveMustRead(t, s, "dst", "/in/pkg/sub/b.txt", "BB")
	if !xferLiveIsDir(s, "dst", "/in/pkg/sub/empty") {
		t.Error("empty folder not copied to the other host")
	}
	xferLiveMustRead(t, s, "src", "/pkg/a.txt", "A")
	if names := xferLiveNames(t, s, "dst", "/in"); strings.Join(names, ",") != "pkg" {
		t.Errorf("destination holds %v, want only pkg", names)
	}

	done := xferLiveFinished(t, log)
	if len(done) != 1 || done[0].Alias != "dst" || done[0].Direction != "copy" || done[0].Error != "" {
		t.Errorf("finished events = %+v", done)
	}
}

func TestTransferLiveCopyBetweenHostsOverwritesFile(t *testing.T) {
	s, _ := xferLiveTwoHosts(t)
	xferLiveWrite(t, s, "src", map[string]string{"/f.txt": "new-content"})
	xferLiveWrite(t, s, "dst", map[string]string{"/in/f.txt": "old"})

	dst, err := s.Copy("src", "/f.txt", "dst", "/in", true)
	if err != nil {
		t.Fatalf("Copy across hosts: %v", err)
	}
	if dst != "/in/f.txt" {
		t.Errorf("Copy returned %q, want /in/f.txt", dst)
	}
	xferLiveMustRead(t, s, "dst", "/in/f.txt", "new-content")
	if names := xferLiveNames(t, s, "dst", "/in"); strings.Join(names, ",") != "f.txt" {
		t.Errorf("destination holds %v, want only f.txt", names)
	}
}
