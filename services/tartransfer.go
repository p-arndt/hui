package services

import (
	"archive/tar"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/p-arndt/hop/pkg/sftpx"
)

// errUnsafePath is returned for archive or remote names that would land outside the target.
var errUnsafePath = errors.New("unsafe path")

// treeNode is one entry of a folder being copied. Name is slash-separated and starts with the
// folder's own base name, so it is also the path inside a tar archive. Src is the local or
// remote path the content is read from.
type treeNode struct {
	Name    string
	Dir     bool
	Size    int64
	Mode    fs.FileMode
	ModTime time.Time
	Src     string
}

// localPerm returns the permission bits to archive for a local node. Windows only reports a
// read-only bit, so it gets the usual defaults instead of 0666 and 0777.
func localPerm(m fs.FileMode, dir bool) fs.FileMode {
	if runtime.GOOS == "windows" {
		if dir {
			return 0o755
		}
		return 0o644
	}
	return m.Perm()
}

// localTree lists the folder root and everything below it. Symlinks and special files are
// skipped. It also returns the summed size of the regular files.
func localTree(root string) ([]treeNode, int64, error) {
	abs := filepath.Clean(root)
	resolved, err := filepath.EvalSymlinks(abs)
	if err != nil {
		return nil, 0, err
	}
	base := filepath.Base(abs)
	var nodes []treeNode
	var total int64
	err = filepath.WalkDir(resolved, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(resolved, p)
		if err != nil {
			return err
		}
		name := base
		if rel != "." {
			name = path.Join(base, filepath.ToSlash(rel))
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		switch mode := info.Mode(); {
		case mode.IsDir():
			nodes = append(nodes, treeNode{Name: name, Dir: true, Mode: localPerm(mode, true), ModTime: info.ModTime()})
		case mode.IsRegular():
			nodes = append(nodes, treeNode{Name: name, Size: info.Size(), Mode: localPerm(mode, false), ModTime: info.ModTime(), Src: p})
			total += info.Size()
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	return nodes, total, nil
}

// remoteTree lists the remote file or folder at root the same way localTree does. Symlinks
// are not followed and special files are skipped.
func remoteTree(sc *sftpx.Client, root string) ([]treeNode, int64, error) {
	root = path.Clean(root)
	info, err := sc.Stat(root)
	if err != nil {
		return nil, 0, err
	}
	name := path.Base(root)
	if !info.IsDir {
		return []treeNode{{Name: name, Size: info.Size, Mode: info.Mode.Perm(), ModTime: time.Unix(info.ModTime, 0), Src: root}}, info.Size, nil
	}
	nodes := []treeNode{{Name: name, Dir: true, Mode: info.Mode.Perm(), ModTime: time.Unix(info.ModTime, 0)}}
	var total int64
	var walk func(dir, prefix string) error
	walk = func(dir, prefix string) error {
		entries, err := sc.List(dir)
		if err != nil {
			return err
		}
		for _, e := range entries {
			if e.Name == "." || e.Name == ".." {
				continue
			}
			child := prefix + "/" + e.Name
			src := path.Join(dir, e.Name)
			switch {
			case e.IsDir:
				nodes = append(nodes, treeNode{Name: child, Dir: true, Mode: e.Mode.Perm(), ModTime: time.Unix(e.ModTime, 0)})
				if err := walk(src, child); err != nil {
					return err
				}
			case e.Mode.IsRegular():
				nodes = append(nodes, treeNode{Name: child, Size: e.Size, Mode: e.Mode.Perm(), ModTime: time.Unix(e.ModTime, 0), Src: src})
				total += e.Size
			}
		}
		return nil
	}
	if err := walk(root, name); err != nil {
		return nil, 0, err
	}
	return nodes, total, nil
}

// writeTarTree writes nodes into tw. open returns the content of a regular-file node. progress
// receives the running byte count of file content, throttled as in copyWithProgress. The
// header size is taken from the walk, so each file is copied to exactly that many bytes: a file
// that grew is cut short, and one that shrank is padded with zeros, as GNU tar does. The
// returned count is the content actually read.
func writeTarTree(ctx context.Context, tw *tar.Writer, nodes []treeNode, open func(treeNode) (io.ReadCloser, error), progress func(done int64)) (int64, error) {
	var done int64
	for _, n := range nodes {
		if err := ctx.Err(); err != nil {
			return done, err
		}
		hdr := &tar.Header{Name: n.Name, Mode: int64(n.Mode.Perm()), ModTime: n.ModTime, Typeflag: tar.TypeReg, Size: n.Size}
		if n.Dir {
			hdr.Typeflag = tar.TypeDir
			hdr.Name += "/"
			hdr.Size = 0
		}
		if err := tw.WriteHeader(hdr); err != nil {
			return done, fmt.Errorf("tar header %s: %w", n.Name, err)
		}
		if n.Dir {
			continue
		}
		src, err := open(n)
		if err != nil {
			return done, err
		}
		base := done
		written, err := copyWithProgress(tw, io.LimitReader(ctxReader{ctx, src}, n.Size), 0, func(d int64) { progress(base + d) })
		src.Close()
		done += written
		if err == nil && written < n.Size {
			// The file shrank after the walk: pad the rest so the archive stays valid.
			_, err = io.CopyN(tw, zeroReader{}, n.Size-written)
		}
		if err != nil {
			return done, fmt.Errorf("tar %s: %w", n.Name, err)
		}
	}
	return done, nil
}

// zeroReader yields an endless stream of zero bytes.
type zeroReader struct{}

func (zeroReader) Read(p []byte) (int, error) {
	for i := range p {
		p[i] = 0
	}
	return len(p), nil
}

// applyExistingModes sets the mode of every node whose archive name is already present remotely
// (in modes) to that remote mode, so a merge does not change the permissions of what exists.
// Nodes that are new keep their local mode.
func applyExistingModes(nodes []treeNode, modes map[string]fs.FileMode) {
	for i, n := range nodes {
		if m, ok := modes[n.Name]; ok {
			nodes[i].Mode = m
		}
	}
}

// archiveRel checks a tar entry name and returns it without its first element (the archived
// folder's own name). It returns "" for that top element itself. Absolute names, backslashes
// and ".." elements are rejected.
func archiveRel(name string) (string, error) {
	if strings.HasPrefix(name, "/") || strings.ContainsRune(name, '\\') {
		return "", fmt.Errorf("%w: %q", errUnsafePath, name)
	}
	name = strings.TrimSuffix(name, "/")
	for _, elem := range strings.Split(name, "/") {
		if elem == ".." {
			return "", fmt.Errorf("%w: %q", errUnsafePath, name)
		}
	}
	_, rest, _ := strings.Cut(name, "/")
	return rest, nil
}

// localPathFor maps a slash-separated relative name below root to a local path. It fails if the
// result would not stay inside root.
func localPathFor(root, rel string) (string, error) {
	if strings.ContainsRune(rel, '\\') {
		return "", fmt.Errorf("%w: %q", errUnsafePath, rel)
	}
	p := filepath.FromSlash(rel)
	if !filepath.IsLocal(p) {
		return "", fmt.Errorf("%w: %q", errUnsafePath, rel)
	}
	dst := filepath.Join(root, p)
	back, err := filepath.Rel(root, dst)
	if err != nil || back == ".." || strings.HasPrefix(back, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("%w: %q", errUnsafePath, rel)
	}
	return dst, nil
}

// extractTar unpacks a tar stream into dstRoot, dropping the archive's first path element.
// Only regular files and folders are created; links and devices are skipped. progress receives
// the running byte count of file content. It returns that total.
func extractTar(ctx context.Context, r io.Reader, dstRoot string, progress func(done int64)) (int64, error) {
	if progress == nil {
		progress = func(int64) {}
	}
	reader := tar.NewReader(r)
	var done int64
	for {
		if err := ctx.Err(); err != nil {
			return done, err
		}
		hdr, err := reader.Next()
		if err == io.EOF {
			return done, nil
		}
		if err != nil {
			return done, fmt.Errorf("read archive: %w", err)
		}
		rel, err := archiveRel(hdr.Name)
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
		switch hdr.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(dst, 0o700); err != nil {
				return done, fmt.Errorf("extract %s: %w", rel, err)
			}
			if err := os.Chmod(dst, hdr.FileInfo().Mode().Perm()|0o700); err != nil {
				return done, fmt.Errorf("extract %s: %w", rel, err)
			}
		case tar.TypeReg:
			if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
				return done, fmt.Errorf("extract %s: %w", rel, err)
			}
			f, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, hdr.FileInfo().Mode().Perm()|0o600)
			if err != nil {
				return done, fmt.Errorf("extract %s: %w", rel, err)
			}
			base := done
			n, err := copyWithProgress(f, ctxReader{ctx, reader}, 0, func(d int64) { progress(base + d) })
			done += n
			if cerr := f.Close(); err == nil {
				err = cerr
			}
			if err != nil {
				return done, fmt.Errorf("extract %s: %w", rel, err)
			}
		default:
			// Links, devices and other special entries are never created.
		}
	}
}

// uniqueLocalPath returns dir/name, or dir/"name (1)", "name (2)", ... for the first one that
// exists according to exists.
func uniqueLocalPath(dir, name string, exists func(string) bool) string {
	p := filepath.Join(dir, name)
	for i := 1; exists(p); i++ {
		p = filepath.Join(dir, fmt.Sprintf("%s (%d)", name, i))
	}
	return p
}

// ctxReader stops reading once ctx is cancelled.
type ctxReader struct {
	ctx context.Context
	r   io.Reader
}

func (c ctxReader) Read(p []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.r.Read(p)
}
