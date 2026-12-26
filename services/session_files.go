package services

import (
	"bufio"
	"bytes"
	"context"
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
	// sftpPacket is the largest block the SFTP client asks for in one request.
	sftpPacket = 32 * 1024
)

var (
	errNoApplication = errors.New("no application")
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

// Download copies a remote file (native save dialog) or folder (native folder dialog; the
// folder is recreated inside the chosen one) to this machine, emitting transfer:progress.
// Returns the local path, or "" if the dialog was cancelled.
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
		return s.downloadFolder(alias, sc, remotePath)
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

	tr := Transfer{ID: newID(), Alias: alias, Direction: "download", Name: info.Name, Total: size}
	ctx, release := s.beginTransfer(tr.ID)
	defer release()

	// Write next to the destination and rename on success, so a failed copy never leaves
	// a truncated file under the chosen name.
	tmp, err := os.CreateTemp(filepath.Dir(local), "."+info.Name+".*.part")
	if err != nil {
		return "", fmt.Errorf("download %s: %w", remotePath, err)
	}
	tmpName := tmp.Name()

	n, err := s.copyTransfer(ctx, tr, 0, tmp, src)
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
	err = cancelErr(ctx, err)
	s.finishTransfer(tr, n, err)
	if err != nil {
		return "", err
	}
	return local, nil
}

// UploadPaths copies the given local files and folders into remoteDir (from the pickers and
// from drag and drop), replacing or merging into what exists, emitting transfer:progress.
// Returns how many top-level entries were uploaded.
func (s *SessionService) UploadPaths(alias, remoteDir string, localPaths []string) (int, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return 0, err
	}
	var errs []error
	ok := 0
	for _, lp := range localPaths {
		var err error
		if info, serr := os.Stat(lp); serr == nil && info.IsDir() {
			err = s.uploadFolder(alias, sc, remoteDir, lp)
		} else {
			err = s.uploadOne(sc, alias, remoteDir, lp)
		}
		if err != nil {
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
	if !info.Mode().IsRegular() {
		return s.failTransfer(tr, fmt.Errorf("upload %s: not a regular file", local))
	}
	tr.Total = info.Size()

	src, err := os.Open(local)
	if err != nil {
		return s.failTransfer(tr, fmt.Errorf("upload %s: %w", local, err))
	}
	defer src.Close()

	ctx, release := s.beginTransfer(tr.ID)
	defer release()

	remote := remoteJoin(remoteDir, name)
	dst, err := sc.Create(remote)
	if err != nil {
		return s.failTransfer(tr, fmt.Errorf("upload %s: %w", name, err))
	}
	n, err := s.copyTransfer(ctx, tr, 0, dst, src)
	if cerr := dst.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = sc.Remove(remote) // drop the partial remote file
		err = fmt.Errorf("upload %s: %w", name, err)
	}
	err = cancelErr(ctx, err)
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
	src, size, err := sc.Open(path)
	if err != nil {
		// Asked only now, so that a file that opens does not pay for it.
		if info, serr := sc.Stat(path); serr == nil && info.IsDir {
			return "", fmt.Errorf("read %s: is a folder", path)
		}
		return "", fmt.Errorf("read %s: %w", path, err)
	}
	// Closing takes a round trip too, and nothing here depends on its outcome.
	defer func() { go closeQuietly(src) }()
	if size > maxPreviewSize {
		return "", errPreviewTooBig
	}
	// Read one byte past the limit: the file may have grown since it was opened.
	data, err := readRemote(src, size, maxPreviewSize+1)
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

// readRemote reads src to its end, but at most limit bytes; size is how many are expected.
// Every Read of an SFTP file waits for at least one round trip, so io.ReadAll, which starts at
// 512 bytes, needs about ten for a few KiB. A buffer larger than one SFTP packet makes the
// client request all blocks, and with them the end of the file, at once.
func readRemote(src io.Reader, size, limit int64) ([]byte, error) {
	buf := make([]byte, min(max(size, sftpPacket)+1, limit))
	n, err := readFull(src, buf)
	if err != nil {
		return nil, err
	}
	if size > 0 && int64(n) == size {
		return buf[:n], nil
	}
	// The size was wrong (files in /proc report 0, a log grows) or the server answers with short
	// blocks: go on until the real end, or a save would cut the file down.
	rest, err := io.ReadAll(io.LimitReader(bufio.NewReaderSize(src, sftpPacket), limit-int64(n)))
	if err != nil {
		return nil, err
	}
	return append(buf[:n], rest...), nil
}

// TailText is the end of a file. Truncated is false when the file was small enough to read whole.
type TailText struct {
	Text      string `json:"text"`
	Truncated bool   `json:"truncated"`
}

// ReadTail returns the last 512 KiB of a remote file as text, for previewing a file too large
// for ReadText (typically a log). The cut lands after the first line break, so the text starts
// on a whole line; a tail that is one single line (its only break at the very end) is kept
// whole and starts mid-line, but never mid-character. Binary files return an error.
func (s *SessionService) ReadTail(alias, path string) (TailText, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return TailText{}, err
	}
	src, size, err := sc.Open(path)
	if err != nil {
		return TailText{}, fmt.Errorf("read %s: %w", path, err)
	}
	defer src.Close()
	cut := size > maxPreviewSize
	if cut {
		seeker, ok := src.(io.Seeker)
		if !ok {
			return TailText{}, errPreviewTooBig
		}
		// A large binary (an image, an archive) shows in its first bytes: no need to fetch the end.
		head := make([]byte, 8192)
		n, err := io.ReadFull(src, head)
		if err != nil && err != io.ErrUnexpectedEOF {
			return TailText{}, fmt.Errorf("read %s: %w", path, err)
		}
		if bytes.IndexByte(head[:n], 0) >= 0 {
			return TailText{}, errBinary
		}
		if _, err := seeker.Seek(size-maxPreviewSize, io.SeekStart); err != nil {
			return TailText{}, fmt.Errorf("read %s: %w", path, err)
		}
	}
	data, err := readRemote(src, min(size, maxPreviewSize), maxPreviewSize)
	if err != nil {
		return TailText{}, fmt.Errorf("read %s: %w", path, err)
	}
	text, err := tailText(data, cut)
	if err != nil {
		return TailText{}, err
	}
	return TailText{Text: text, Truncated: cut}, nil
}

// tailText trims a chunk read from the middle of a file (cut) to start after its first line
// break, or failing that at the first whole UTF-8 character, then checks that it is text. A
// chunk whose only break is its last byte is one partial line: dropping it would leave nothing
// to show, so it is kept from its first whole character.
func tailText(data []byte, cut bool) (string, error) {
	if cut {
		if i := bytes.IndexByte(data, '\n'); i >= 0 && i < len(data)-1 {
			data = data[i+1:]
		} else {
			for len(data) > 0 && !utf8.RuneStart(data[0]) {
				data = data[1:]
			}
		}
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

// copyTransfer copies src to dst, emitting progress events for tr. base is the number of bytes
// already done by earlier copies of the same transfer. Cancelling ctx stops the copy and closes
// src and dst, which unblocks a read or write stuck on the network. The final event is left to
// the caller via finishTransfer.
func (s *SessionService) copyTransfer(ctx context.Context, tr Transfer, base int64, dst io.Writer, src io.Reader) (int64, error) {
	stop := context.AfterFunc(ctx, func() {
		closeQuietly(src)
		closeQuietly(dst)
	})
	defer stop()
	return copyWithProgress(dst, ctxReader{ctx, src}, 0, func(done int64) {
		tr.Done = base + done
		s.send(EventTransfer, tr)
	})
}

// closeQuietly closes v if it is an io.Closer. Its error is ignored.
func closeQuietly(v any) {
	if c, ok := v.(io.Closer); ok {
		c.Close()
	}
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
