package services

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"time"
	"unicode/utf8"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/p-arndt/hop/pkg/sftpx"
)

const (
	maxPreviewSize   = 512 * 1024
	progressInterval = 100 * time.Millisecond
)

var (
	errNoApplication = errors.New("no application")
	errFolderNoDL    = errors.New("download of folders is not supported yet")
	errPreviewTooBig = errors.New("file is larger than 512 KiB")
	errBinary        = errors.New("binary file")
)

// Mkdir creates a remote directory.
func (s *SessionService) Mkdir(alias, path string) error {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return err
	}
	if err := sc.Mkdir(path); err != nil {
		return fmt.Errorf("mkdir %s: %w", path, err)
	}
	return nil
}

// Rename moves/renames a remote path.
func (s *SessionService) Rename(alias, from, to string) error {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return err
	}
	if err := sc.Rename(from, to); err != nil {
		return fmt.Errorf("rename %s → %s: %w", from, to, err)
	}
	return nil
}

// Remove deletes a remote file, or a directory (recursively only if recursive is true).
func (s *SessionService) Remove(alias, path string, recursive bool) error {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return err
	}
	if recursive {
		err = sc.RemoveAll(path)
	} else {
		err = sc.Remove(path)
	}
	if err != nil {
		return fmt.Errorf("remove %s: %w", path, err)
	}
	return nil
}

// Download asks for a local destination with a native save dialog and copies the remote file
// there, emitting transfer:progress. Returns the local path, or "" if the dialog was cancelled.
func (s *SessionService) Download(alias, remotePath string) (string, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return "", err
	}
	info, err := sc.Stat(remotePath)
	if err != nil {
		return "", fmt.Errorf("download %s: %w", remotePath, err)
	}
	if info.IsDir {
		return "", errFolderNoDL
	}
	local, err := askSavePath(info.Name)
	if err != nil || local == "" {
		return "", err
	}

	src, size, err := sc.Open(remotePath)
	if err != nil {
		return "", fmt.Errorf("download %s: %w", remotePath, err)
	}
	defer src.Close()

	// Write next to the destination and rename on success, so a failed copy never leaves
	// a truncated file under the chosen name.
	tmp, err := os.CreateTemp(filepath.Dir(local), "."+info.Name+".*.part")
	if err != nil {
		return "", fmt.Errorf("download %s: %w", remotePath, err)
	}
	tmpName := tmp.Name()

	tr := Transfer{ID: newID(), Alias: alias, Direction: "download", Name: info.Name, Total: size}
	n, err := s.copyTransfer(tr, tmp, src)
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(tmpName, local)
	}
	if err != nil {
		os.Remove(tmpName)
		err = fmt.Errorf("download %s: %w", remotePath, err)
	}
	s.finishTransfer(tr, n, err)
	if err != nil {
		return "", err
	}
	return local, nil
}

// Upload asks for local files with a native open dialog (multi-select) and copies them into
// remoteDir, emitting transfer:progress. Returns how many files were uploaded (0 if cancelled).
func (s *SessionService) Upload(alias, remoteDir string) (int, error) {
	if _, err := s.sftpFor(alias); err != nil {
		return 0, err
	}
	files, err := askOpenPaths(remoteDir)
	if err != nil || len(files) == 0 {
		return 0, err
	}
	return s.UploadPaths(alias, remoteDir, files)
}

// UploadPaths copies the given local files into remoteDir (used for drag and drop onto the
// file browser), emitting transfer:progress. Returns how many files were uploaded.
func (s *SessionService) UploadPaths(alias, remoteDir string, localPaths []string) (int, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return 0, err
	}
	var errs []error
	ok := 0
	for _, lp := range localPaths {
		if err := s.uploadOne(sc, alias, remoteDir, lp); err != nil {
			errs = append(errs, err)
			continue
		}
		ok++
	}
	if ok == 0 && len(errs) > 0 {
		return 0, errors.Join(errs...)
	}
	return ok, nil
}

// uploadOne copies one local regular file to remoteDir/basename. Failures are reported as a
// finished transfer event with Error set, and returned.
func (s *SessionService) uploadOne(sc *sftpx.Client, alias, remoteDir, local string) error {
	name := filepath.Base(local)
	tr := Transfer{ID: newID(), Alias: alias, Direction: "upload", Name: name}

	info, err := os.Stat(local)
	if err != nil {
		return s.failTransfer(tr, fmt.Errorf("upload %s: %w", local, err))
	}
	if info.IsDir() {
		return s.failTransfer(tr, fmt.Errorf("upload %s: folders are not supported yet", local))
	}
	if !info.Mode().IsRegular() {
		return s.failTransfer(tr, fmt.Errorf("upload %s: not a regular file", local))
	}
	tr.Total = info.Size()

	src, err := os.Open(local)
	if err != nil {
		return s.failTransfer(tr, fmt.Errorf("upload %s: %w", local, err))
	}
	defer src.Close()

	remote := remoteJoin(remoteDir, name)
	dst, err := sc.Create(remote)
	if err != nil {
		return s.failTransfer(tr, fmt.Errorf("upload %s: %w", name, err))
	}
	n, err := s.copyTransfer(tr, dst, src)
	if cerr := dst.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = sc.Remove(remote) // drop the partial remote file
		err = fmt.Errorf("upload %s: %w", name, err)
	}
	s.finishTransfer(tr, n, err)
	return err
}

// ReadText returns a remote file's content for preview, at most 512 KiB; larger or binary
// files return an error saying so.
func (s *SessionService) ReadText(alias, path string) (string, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return "", err
	}
	info, err := sc.Stat(path)
	if err != nil {
		return "", fmt.Errorf("read %s: %w", path, err)
	}
	if info.IsDir {
		return "", fmt.Errorf("read %s: is a folder", path)
	}
	if info.Size > maxPreviewSize {
		return "", errPreviewTooBig
	}
	src, _, err := sc.Open(path)
	if err != nil {
		return "", fmt.Errorf("read %s: %w", path, err)
	}
	defer src.Close()
	// Read one byte past the limit: the file may have grown since Stat.
	data, err := io.ReadAll(io.LimitReader(src, maxPreviewSize+1))
	if err != nil {
		return "", fmt.Errorf("read %s: %w", path, err)
	}
	if len(data) > maxPreviewSize {
		return "", errPreviewTooBig
	}
	if isBinary(data) {
		return "", errBinary
	}
	return string(data), nil
}

// isBinary reports whether data has a NUL byte in its first 8 KiB or is not valid UTF-8.
func isBinary(data []byte) bool {
	head := data
	if len(head) > 8192 {
		head = head[:8192]
	}
	if bytes.IndexByte(head, 0) >= 0 {
		return true
	}
	return !utf8.Valid(data)
}

// copyTransfer copies src to dst, emitting progress events for tr. It does not emit the
// final event; the caller reports that via finishTransfer once the whole transfer is done.
func (s *SessionService) copyTransfer(tr Transfer, dst io.Writer, src io.Reader) (int64, error) {
	return copyWithProgress(dst, src, tr.Total, func(done int64) {
		tr.Done = done
		s.send(EventTransfer, tr)
	})
}

// finishTransfer emits the final transfer event (Finished, and Error when err is set).
func (s *SessionService) finishTransfer(tr Transfer, done int64, err error) {
	tr.Done = done
	tr.Finished = true
	if err != nil {
		tr.Error = err.Error()
	}
	s.send(EventTransfer, tr)
}

// failTransfer reports a transfer that failed before any bytes moved, and returns err.
func (s *SessionService) failTransfer(tr Transfer, err error) error {
	s.finishTransfer(tr, 0, err)
	return err
}

// copyWithProgress copies src to dst and calls report with the running byte count, at most
// once per progressInterval (plus whenever total is reached). It always reports the final
// count, so the last report is never dropped by the throttle. total may be 0 if unknown.
func copyWithProgress(dst io.Writer, src io.Reader, total int64, report func(done int64)) (int64, error) {
	cr := &countingReader{r: src, total: total, report: report}
	n, err := io.Copy(dst, cr)
	report(n)
	return n, err
}

type countingReader struct {
	r      io.Reader
	total  int64
	done   int64
	last   time.Time
	report func(done int64)
}

func (c *countingReader) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	if n > 0 {
		c.done += int64(n)
		now := time.Now()
		if now.Sub(c.last) >= progressInterval || (c.total > 0 && c.done >= c.total) {
			c.last = now
			c.report(c.done)
		}
	}
	return n, err
}

// remoteJoin joins a remote directory and a file name with POSIX separators.
func remoteJoin(dir, name string) string {
	return path.Join(dir, name)
}

// askSavePath shows the native save dialog. It returns "" when the user cancels.
func askSavePath(name string) (string, error) {
	app := application.Get()
	if app == nil {
		return "", errNoApplication
	}
	return app.Dialog.SaveFileWithOptions(&application.SaveFileDialogOptions{
		Title:    "Save " + name,
		Filename: name,
	}).PromptForSingleSelection()
}

// askOpenPaths shows the native multi-select file dialog. It returns nil when cancelled.
func askOpenPaths(remoteDir string) ([]string, error) {
	app := application.Get()
	if app == nil {
		return nil, errNoApplication
	}
	return app.Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		CanChooseFiles:          true,
		CanChooseDirectories:    false,
		AllowsMultipleSelection: true,
		Title:                   "Upload to " + remoteDir,
	}).PromptForMultipleSelection()
}

// WriteText saves content to a remote file (used by the built-in editor). Regular files are
// replaced atomically and keep their permission bits; a missing file is created.
func (s *SessionService) WriteText(alias, path, content string) error {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return err
	}
	if err := sc.WriteFile(path, []byte(content)); err != nil {
		return fmt.Errorf("save %s: %w", path, err)
	}
	return nil
}
