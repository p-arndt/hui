package services

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/p-arndt/hop/pkg/sftpx"
)

// FilesDropped is emitted (EventFilesDropped) when local files/folders are dropped from the OS
// onto an element with data-file-drop-target. Alias and Dir come from the element's
// data-drop-alias and data-drop-dir attributes.
type FilesDropped struct {
	Alias string   `json:"alias"`
	Dir   string   `json:"dir"`
	Paths []string `json:"paths"`
}

var errCancelled = errors.New("cancelled")

// CreateFile creates an empty remote file. It fails if path already exists.
func (s *SessionService) CreateFile(alias, path string) error {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return err
	}
	if _, err := sc.Stat(path); err == nil {
		return fmt.Errorf("create %s: already exists", path)
	}
	f, err := sc.Create(path)
	if err != nil {
		return fmt.Errorf("create %s: %w", path, err)
	}
	if err := f.Close(); err != nil {
		return fmt.Errorf("create %s: %w", path, err)
	}
	return nil
}

// Move moves a remote file or folder into dstDir (keeping its name) and returns the new path.
// When overwrite is false and dstDir/name exists, it fails; when true, the existing entry is
// removed first.
func (s *SessionService) Move(alias, src, dstDir string, overwrite bool) (string, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return "", err
	}
	src = path.Clean(src)
	name, err := remoteBase(src)
	if err != nil {
		return "", fmt.Errorf("move %s: %w", src, err)
	}
	dst := remoteJoin(dstDir, name)
	// Checked before any removal: overwriting dst must never delete the source or one of its parents.
	if dst == src || strings.HasPrefix(dst, src+"/") || strings.HasPrefix(src, dst+"/") {
		return "", fmt.Errorf("move %s: destination %s is the source or overlaps it", src, dst)
	}
	// An existing dst is renamed aside rather than removed, so a failed move can put it back.
	var backup string
	if _, err := sc.Stat(dst); err == nil {
		if !overwrite {
			return "", fmt.Errorf("move %s: %s already exists", src, dst)
		}
		backup = path.Join(dstDir, "."+name+".hui-replaced-"+newID())
		if err := sc.Rename(dst, backup); err != nil {
			return "", fmt.Errorf("move %s: replace %s: %w", src, dst, err)
		}
	}
	if err := sc.Move(src, dstDir, nil); err != nil {
		if backup != "" {
			if rerr := sc.Rename(backup, dst); rerr != nil {
				return "", fmt.Errorf("move %s: %w (restoring %s from %s failed: %v)", src, err, dst, backup, rerr)
			}
		}
		return "", fmt.Errorf("move %s: %w", src, err)
	}
	if backup != "" {
		_ = sc.RemoveAll(backup) // the moved entry is in place; a leftover backup is harmless
	}
	return dst, nil
}

// Existing returns which of names already exist directly inside remoteDir.
func (s *SessionService) Existing(alias, remoteDir string, names []string) ([]string, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return nil, err
	}
	var out []string
	for _, name := range names {
		if _, err := sc.Stat(remoteJoin(remoteDir, name)); err == nil {
			out = append(out, name)
		}
	}
	return out, nil
}

// PickUploadFiles shows the native multi-select file dialog. Returns nil when cancelled.
func (s *SessionService) PickUploadFiles(remoteDir string) ([]string, error) {
	return askOpenPaths(remoteDir)
}

// PickUploadFolder shows the native folder dialog. Returns "" when cancelled.
func (s *SessionService) PickUploadFolder(remoteDir string) (string, error) {
	return askFolder("Upload a folder to " + remoteDir)
}

// DownloadArchive asks for a local .tar.gz destination with a native save dialog and writes
// the remote file or folder there as a gzipped tar. Returns the local path, or "" if cancelled.
func (s *SessionService) DownloadArchive(alias, remotePath string) (string, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return "", err
	}
	clean := path.Clean(remotePath)
	name, err := remoteBase(clean)
	if err != nil {
		return "", fmt.Errorf("archive %s: %w", remotePath, err)
	}
	if _, err := sc.Stat(clean); err != nil {
		return "", fmt.Errorf("archive %s: %w", remotePath, err)
	}
	local, err := askSavePath(name + ".tar.gz")
	if err != nil || local == "" {
		return "", err
	}

	tr := Transfer{ID: newID(), Alias: alias, Direction: "download", Name: name + ".tar.gz"}
	ctx, release := s.beginTransfer(tr.ID)
	defer release()

	// Write to a .part file next to the destination and rename on success.
	tmp, err := os.CreateTemp(filepath.Dir(local), "."+filepath.Base(local)+".*.part")
	if err != nil {
		return "", fmt.Errorf("archive %s: %w", remotePath, err)
	}
	n, err := s.writeArchive(ctx, alias, sc, tr, clean, name, tmp)
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(tmp.Name(), local)
	}
	if err != nil {
		os.Remove(tmp.Name())
		err = fmt.Errorf("archive %s: %w", remotePath, err)
	}
	err = cancelErr(ctx, err)
	s.finishTransfer(tr, n, err)
	if err != nil {
		return "", err
	}
	return local, nil
}

// CancelTransfer stops a running upload or download by its Transfer.ID. Unknown IDs are ignored.
func (s *SessionService) CancelTransfer(id string) {
	s.mu.Lock()
	cancel := s.cancels[id]
	s.mu.Unlock()
	if cancel != nil {
		cancel()
	}
}

// beginTransfer registers a cancellable context under a transfer ID. The returned func
// unregisters it and cancels the context; call it once the transfer has finished.
func (s *SessionService) beginTransfer(id string) (context.Context, func()) {
	ctx, cancel := context.WithCancel(context.Background())
	s.mu.Lock()
	if s.cancels == nil {
		s.cancels = make(map[string]context.CancelFunc)
	}
	s.cancels[id] = cancel
	s.mu.Unlock()
	return ctx, func() {
		s.mu.Lock()
		delete(s.cancels, id)
		s.mu.Unlock()
		cancel()
	}
}

// cancelErr turns the error of a cancelled transfer into errCancelled, so the final event says
// "cancelled" whatever the copy happened to return.
func cancelErr(ctx context.Context, err error) error {
	if err != nil && ctx.Err() != nil {
		return errCancelled
	}
	return err
}

// remoteBase returns the last element of a remote path, refusing the root and other paths
// that have no name of their own.
func remoteBase(p string) (string, error) {
	name := path.Base(path.Clean(p))
	if name == "/" || name == "." || name == ".." {
		return "", errors.New("the root folder cannot be transferred")
	}
	return name, nil
}

// pathExists reports whether a local path exists (without following a final symlink).
func pathExists(p string) bool {
	_, err := os.Lstat(p)
	return err == nil
}

// askFolder shows the native folder dialog with the given title. It returns "" when cancelled.
func askFolder(title string) (string, error) {
	app := application.Get()
	if app == nil {
		return "", errNoApplication
	}
	return app.Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		CanChooseFiles:       false,
		CanChooseDirectories: true,
		Title:                title,
	}).PromptForSingleSelection()
}

// uploadFolder copies the local folder local into remoteDir, merging into what exists there.
// It uses a tar stream when the host has tar, and SFTP otherwise. Entries that already exist
// remotely keep their remote mode, so a merge does not change them.
func (s *SessionService) uploadFolder(alias string, sc *sftpx.Client, remoteDir, local string) error {
	name := filepath.Base(filepath.Clean(local))
	tr := Transfer{ID: newID(), Alias: alias, Direction: "upload", Name: name}
	ctx, release := s.beginTransfer(tr.ID)
	defer release()

	nodes, total, err := localTree(local)
	if err != nil {
		return s.failTransfer(tr, fmt.Errorf("upload %s: %w", local, err))
	}
	tr.Total = total

	// A folder that did not exist before is removed again if the upload fails; a merged one is left as it is.
	top := remoteJoin(remoteDir, name)
	_, serr := sc.Stat(top)
	existed := serr == nil
	if existed {
		remote, _, err := remoteTree(sc, top)
		if err != nil {
			return s.failTransfer(tr, fmt.Errorf("upload %s: list %s: %w", name, top, err))
		}
		modes := make(map[string]fs.FileMode, len(remote))
		for _, n := range remote {
			modes[n.Name] = n.Mode
		}
		applyExistingModes(nodes, modes)
	}

	var n int64
	if s.remoteHasTar(alias) {
		n, err = s.tarUpload(ctx, alias, tr, remoteDir, nodes, openLocal)
	} else {
		n, err = s.sftpUpload(ctx, sc, tr, remoteDir, nodes, openLocal)
	}
	if err != nil {
		err = fmt.Errorf("upload %s: %w", name, err)
		if !existed {
			_ = sc.RemoveAll(top)
		}
	}
	err = cancelErr(ctx, err)
	s.finishTransfer(tr, n, err)
	return err
}

// openTreeNode opens the content of a regular-file treeNode for reading.
type openTreeNode func(treeNode) (io.ReadCloser, error)

// openLocal reads a node of a localTree.
func openLocal(n treeNode) (io.ReadCloser, error) { return os.Open(n.Src) }

// tarUpload streams the tree as a tar archive into `tar -xf -` on the remote host. open reads
// each file's content, from this machine or from another host.
func (s *SessionService) tarUpload(ctx context.Context, alias string, tr Transfer, remoteDir string, nodes []treeNode, open openTreeNode) (int64, error) {
	var n int64
	err := s.runRemote(ctx, alias, "remote tar", tarExtractCmd(remoteDir), func(stdin io.WriteCloser, _ io.Reader) error {
		tw := tar.NewWriter(stdin)
		var err error
		n, err = writeTarTree(ctx, tw, nodes, open, func(done int64) {
			tr.Done = done
			s.send(EventTransfer, tr)
		})
		if err == nil {
			err = tw.Close()
		}
		if err == nil {
			err = stdin.Close()
		}
		return err
	})
	return n, err
}

// sftpUpload copies the tree file by file over SFTP, creating remote folders as needed. It does
// not set modes: existing entries keep theirs, and new ones get the server's defaults.
func (s *SessionService) sftpUpload(ctx context.Context, sc *sftpx.Client, tr Transfer, remoteDir string, nodes []treeNode, open openTreeNode) (int64, error) {
	var done int64
	for _, n := range nodes {
		if err := ctx.Err(); err != nil {
			return done, err
		}
		remote := remoteJoin(remoteDir, n.Name)
		if n.Dir {
			if err := sc.Mkdir(remote); err != nil {
				return done, fmt.Errorf("mkdir %s: %w", remote, err)
			}
			continue
		}
		src, err := open(n)
		if err != nil {
			return done, fmt.Errorf("open %s: %w", n.Src, err)
		}
		dst, err := sc.Create(remote)
		if err != nil {
			src.Close()
			return done, fmt.Errorf("create %s: %w", remote, err)
		}
		written, err := s.copyTransfer(ctx, tr, done, dst, src)
		src.Close()
		if cerr := dst.Close(); err == nil {
			err = cerr
		}
		done += written
		if err != nil {
			_ = sc.Remove(remote) // drop the partial remote file
			return done, fmt.Errorf("upload %s: %w", remote, err)
		}
	}
	return done, nil
}

// downloadFolder copies the remote folder remotePath into a folder the user picks. The copy
// goes to a temporary folder that is renamed to <name> (or "<name> (n)") when complete.
func (s *SessionService) downloadFolder(alias string, sc *sftpx.Client, remotePath string) (string, error) {
	name, err := remoteBase(remotePath)
	if err != nil {
		return "", fmt.Errorf("download %s: %w", remotePath, err)
	}
	chosen, err := askFolder("Download " + name + " to…")
	if err != nil {
		return "", fmt.Errorf("download %s: choose folder: %w", remotePath, err)
	}
	if chosen == "" {
		return "", nil
	}
	local := uniqueLocalPath(chosen, name, pathExists)

	tr := Transfer{ID: newID(), Alias: alias, Direction: "download", Name: name}
	ctx, release := s.beginTransfer(tr.ID)
	defer release()

	tmp, err := os.MkdirTemp(chosen, "."+name+".*.part")
	if err != nil {
		return "", fmt.Errorf("download %s: %w", remotePath, err)
	}
	n, err := s.fetchRemoteFolder(ctx, alias, sc, tr, remotePath, tmp)
	if err == nil {
		err = os.Chmod(tmp, 0o755)
	}
	if err == nil {
		err = os.Rename(tmp, local)
	}
	if err != nil {
		os.RemoveAll(tmp)
		err = fmt.Errorf("download %s: %w", remotePath, err)
	}
	err = cancelErr(ctx, err)
	s.finishTransfer(tr, n, err)
	if err != nil {
		return "", err
	}
	return local, nil
}

// fetchRemoteFolder fills dstRoot with the contents of the remote folder remotePath, using a
// remote tar stream when available and SFTP otherwise.
func (s *SessionService) fetchRemoteFolder(ctx context.Context, alias string, sc *sftpx.Client, tr Transfer, remotePath, dstRoot string) (int64, error) {
	clean := path.Clean(remotePath)
	if s.remoteHasTar(alias) {
		var n int64
		err := s.runRemote(ctx, alias, "remote tar", tarCreateCmd(path.Dir(clean), path.Base(clean), false), func(_ io.WriteCloser, stdout io.Reader) error {
			var err error
			n, err = extractTar(ctx, stdout, dstRoot, func(done int64) {
				tr.Done = done
				s.send(EventTransfer, tr)
			})
			return err
		})
		return n, err
	}

	nodes, _, err := remoteTree(sc, clean)
	if err != nil {
		return 0, fmt.Errorf("list %s: %w", clean, err)
	}
	return s.downloadTreeSFTP(ctx, sc, tr, nodes, dstRoot)
}

// downloadTreeSFTP writes the remote nodes into dstRoot over SFTP, dropping the top element.
func (s *SessionService) downloadTreeSFTP(ctx context.Context, sc *sftpx.Client, tr Transfer, nodes []treeNode, dstRoot string) (int64, error) {
	var done int64
	for _, n := range nodes {
		if err := ctx.Err(); err != nil {
			return done, err
		}
		rel, err := archiveRel(n.Name)
		if err != nil {
			return done, err
		}
		if rel == "" {
			continue
		}
		dst, err := localPathFor(dstRoot, rel)
		if err != nil {
			return done, err
		}
		if n.Dir {
			if err := os.MkdirAll(dst, 0o700); err != nil {
				return done, fmt.Errorf("mkdir %s: %w", dst, err)
			}
			if err := os.Chmod(dst, n.Mode|0o700); err != nil {
				return done, fmt.Errorf("chmod %s: %w", dst, err)
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
			return done, fmt.Errorf("mkdir %s: %w", filepath.Dir(dst), err)
		}
		f, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, n.Mode|0o600)
		if err != nil {
			return done, fmt.Errorf("create %s: %w", dst, err)
		}
		src, _, err := sc.Open(n.Src)
		if err != nil {
			f.Close()
			return done, fmt.Errorf("open %s: %w", n.Src, err)
		}
		written, err := s.copyTransfer(ctx, tr, done, f, src)
		src.Close()
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		done += written
		if err != nil {
			return done, fmt.Errorf("download %s: %w", n.Src, err)
		}
	}
	return done, nil
}

// writeArchive writes the remote file or folder remotePath to w as a gzipped tar. It uses a
// remote tar when available, and builds the archive locally over SFTP otherwise.
func (s *SessionService) writeArchive(ctx context.Context, alias string, sc *sftpx.Client, tr Transfer, remotePath, name string, w io.Writer) (int64, error) {
	if s.remoteHasTar(alias) {
		return s.tarStream(ctx, alias, tr, tarCreateCmd(path.Dir(remotePath), name, true), w)
	}
	nodes, _, err := remoteTree(sc, remotePath)
	if err != nil {
		return 0, fmt.Errorf("list %s: %w", remotePath, err)
	}
	gz := gzip.NewWriter(w)
	tw := tar.NewWriter(gz)
	n, err := writeTarTree(ctx, tw, nodes, func(node treeNode) (io.ReadCloser, error) {
		rc, _, err := sc.Open(node.Src)
		return rc, err
	}, func(done int64) {
		tr.Done = done
		s.send(EventTransfer, tr)
	})
	if cerr := tw.Close(); err == nil {
		err = cerr
	}
	if cerr := gz.Close(); err == nil {
		err = cerr
	}
	return n, err
}
