package services

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"path"
	"strconv"
	"strings"

	"github.com/p-arndt/hop/pkg/sftpx"
)

// Copy copies the remote file or folder src on srcAlias into dstDir on dstAlias and returns the
// new path. On one host with a shell the host copies it itself (cp). Otherwise hui relays it,
// since one host cannot log in to the other: a tar stream from one tar to the other when both
// have tar, and over SFTP otherwise (which drops modes when the target has no tar).
//
// When dstDir already has the name, overwrite replaces that entry; without overwrite, or when
// pasting onto the source itself, the copy gets a free name ("name (1)"). The copy is built in
// a hidden staging folder inside dstDir and moved into place once complete, so a failed or
// cancelled copy leaves nothing behind.
func (s *SessionService) Copy(srcAlias, src, dstAlias, dstDir string, overwrite bool) (string, error) {
	ssc, err := s.sftpFor(srcAlias)
	if err != nil {
		return "", err
	}
	dsc, err := s.sftpFor(dstAlias)
	if err != nil {
		return "", err
	}
	src = path.Clean(src)
	dstDir = path.Clean(dstDir)
	name, err := remoteBase(src)
	if err != nil {
		return "", fmt.Errorf("copy %s: %w", src, err)
	}
	info, err := ssc.Stat(src)
	if err != nil {
		return "", fmt.Errorf("copy %s: %w", src, err)
	}
	same := srcAlias == dstAlias
	onHost := same && s.remoteHasTar(dstAlias)
	if onHost && info.IsDir {
		// The check in copyTarget compares paths as written; this one sees through symlinks.
		if err := s.checkNotIntoItself(dstAlias, src, dstDir); err != nil {
			return "", fmt.Errorf("copy %s: %w", src, err)
		}
	}
	// Listed rather than stat'ed, so a broken symlink counts as a taken name.
	entries, err := dsc.List(dstDir)
	if err != nil {
		return "", fmt.Errorf("copy %s: list %s: %w", src, dstDir, err)
	}
	taken := make(map[string]bool, len(entries))
	for _, e := range entries {
		taken[e.Name] = true
	}
	exists := func(p string) bool { return path.Dir(p) == dstDir && taken[path.Base(p)] }
	dst, replace, err := copyTarget(src, dstDir, info.IsDir, same, overwrite, exists)
	if err != nil {
		return "", fmt.Errorf("copy %s: %w", src, err)
	}

	tr := Transfer{ID: newID(), Alias: dstAlias, Direction: "copy", Name: name}
	if !info.IsDir && !onHost {
		tr.Total = info.Size // cp on the host reports no progress
	}
	ctx, release := s.beginTransfer(tr.ID)
	defer release()
	s.send(EventTransfer, tr) // shows the copy (and its cancel button) before the first byte

	stage := remoteJoin(dstDir, ".hui-copy-"+newID())
	if err := dsc.Mkdir(stage); err != nil {
		return "", s.failTransfer(tr, fmt.Errorf("copy %s: %w", src, err))
	}
	// Empty after a successful copy; after a failed one, this drops what arrived.
	defer func() { _ = dsc.RemoveAll(stage) }()

	var n int64
	switch {
	case onHost:
		// A host with tar has a POSIX shell, so it has cp. -P keeps links as links, -p keeps modes
		// and times. The shell prints its pid and becomes cp (exec), so a cancel can stop cp and
		// wait for it before the staging folder is removed.
		pid := 0
		cmd := posixSh("echo $$; exec cp -pPR -- " + shellQuote(src) + " " + shellQuote(stage+"/"))
		err = s.runRemote(ctx, dstAlias, "remote cp", cmd, func(_ io.WriteCloser, stdout io.Reader) error {
			line, err := bufio.NewReader(stdout).ReadString('\n')
			pid, _ = strconv.Atoi(strings.TrimSpace(line))
			return err
		})
		if ctx.Err() != nil && pid > 0 {
			s.stopRemote(dstAlias, pid)
		}
	default:
		// Also one host without tar: copied file by file, so a cancel stops it.
		n, err = s.relayCopy(ctx, &tr, srcAlias, ssc, src, dstAlias, dsc, stage)
	}
	if err == nil {
		err = placeCopy(dsc, remoteJoin(stage, name), dst, dstDir, replace)
	}
	if err != nil {
		err = fmt.Errorf("copy %s: %w", src, err)
	}
	err = cancelErr(ctx, err)
	s.finishTransfer(tr, n, err)
	if err != nil {
		return "", err
	}
	return dst, nil
}

// relayCopy copies src from one host into stage on another, through this process. It sets
// tr.Total when it learns the size.
func (s *SessionService) relayCopy(ctx context.Context, tr *Transfer, srcAlias string, ssc *sftpx.Client, src, dstAlias string, dsc *sftpx.Client, stage string) (int64, error) {
	dstTar := s.remoteHasTar(dstAlias)
	if dstTar && s.remoteHasTar(srcAlias) {
		var n int64
		err := s.runRemote(ctx, srcAlias, "remote tar", tarCreateCmd(path.Dir(src), path.Base(src), false), func(_ io.WriteCloser, stdout io.Reader) error {
			return s.runRemote(ctx, dstAlias, "remote tar", tarExtractCmd(stage), func(stdin io.WriteCloser, _ io.Reader) error {
				var err error
				n, err = s.copyTransfer(ctx, *tr, 0, stdin, stdout)
				if err == nil {
					err = stdin.Close()
				}
				return err
			})
		})
		return n, err
	}

	nodes, total, err := remoteTree(ssc, src)
	if err != nil {
		return 0, fmt.Errorf("list %s: %w", src, err)
	}
	tr.Total = total
	open := func(n treeNode) (io.ReadCloser, error) {
		rc, _, err := ssc.Open(n.Src)
		return rc, err
	}
	if dstTar {
		// A tar built here still carries the modes, which plain SFTP writes would lose.
		return s.tarUpload(ctx, dstAlias, *tr, stage, nodes, open)
	}
	return s.sftpUpload(ctx, dsc, *tr, stage, nodes, open)
}

// checkNotIntoItself refuses copying the folder src into dstDir when dstDir is src or lies below
// it once symlinks are resolved on the host. It needs a shell on alias.
func (s *SessionService) checkNotIntoItself(alias, src, dstDir string) error {
	client, err := s.sshFor(alias)
	if err != nil {
		return err
	}
	resolve := func(dir string) (string, error) {
		out, err := client.Output(posixSh("cd -P -- " + shellQuote(dir) + " && pwd -P"))
		if err != nil {
			return "", fmt.Errorf("resolve %s: %w", dir, err)
		}
		return path.Clean(strings.TrimSpace(out)), nil
	}
	// src itself is copied as a link if it is one, so only its folder is resolved.
	parent, err := resolve(path.Dir(src))
	if err != nil {
		return err
	}
	dst, err := resolve(dstDir)
	if err != nil {
		return err
	}
	if within(dst, path.Join(parent, path.Base(src))) {
		return errors.New("a folder cannot be copied into itself")
	}
	return nil
}

// stopRemote ends process pid on alias and waits up to about ten seconds for it to go. Best
// effort: it backs up the signal a cancel sends, which some servers ignore.
func (s *SessionService) stopRemote(alias string, pid int) {
	client, err := s.sshFor(alias)
	if err != nil {
		return
	}
	p := strconv.Itoa(pid)
	_, _ = client.Output(posixSh("kill " + p + " 2>/dev/null; i=0; while kill -0 " + p + " 2>/dev/null && [ $i -lt 10 ]; do sleep 1; i=$((i+1)); done"))
}

// posixSh runs script with sh, whatever the user's login shell is (fish has no $$ or $((…))).
func posixSh(script string) string {
	return "sh -c " + shellQuote(script)
}

// placeCopy moves the finished copy from staged to dst. With replace, the entry at dst is put
// aside first and restored if the move fails.
func placeCopy(sc *sftpx.Client, staged, dst, dstDir string, replace bool) error {
	if !replace {
		return sc.Rename(staged, dst)
	}
	backup := remoteJoin(dstDir, ".hui-replaced-"+newID())
	if err := sc.Rename(dst, backup); err != nil {
		return fmt.Errorf("replace %s: %w", dst, err)
	}
	if err := sc.Rename(staged, dst); err != nil {
		if rerr := sc.Rename(backup, dst); rerr != nil {
			return fmt.Errorf("%w (restoring %s from %s failed: %v)", err, dst, backup, rerr)
		}
		return err
	}
	_ = sc.RemoveAll(backup) // the copy is in place; a leftover backup is harmless
	return nil
}

// copyTarget decides where a copy of src goes in dstDir: dstDir/<name>, or a free numbered
// name when that is taken and must not be replaced (overwrite off, or the source itself).
// replace says the existing entry is to be replaced. same says both are on one host, where a
// folder cannot go into itself and an entry holding the source cannot be replaced.
func copyTarget(src, dstDir string, isDir, same, overwrite bool, exists func(string) bool) (dst string, replace bool, err error) {
	name, err := remoteBase(src)
	if err != nil {
		return "", false, err
	}
	if same && within(dstDir, src) {
		return "", false, errors.New("a folder cannot be copied into itself")
	}
	dst = remoteJoin(dstDir, name)
	if !exists(dst) {
		return dst, false, nil
	}
	switch {
	case !overwrite || (same && dst == src):
		return uniqueRemotePath(dstDir, name, isDir, exists), false, nil
	case same && within(src, dst):
		return "", false, fmt.Errorf("%s contains the source and cannot be replaced", dst)
	}
	return dst, true, nil
}

// within reports whether p is dir or lies below it. Both must be clean.
func within(p, dir string) bool {
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, "/")+"/")
}

// uniqueRemotePath returns dir/name, or the first free numbered name when that is taken: for a
// file the number goes before the extension ("app (1).yml"), for a folder at the end.
func uniqueRemotePath(dir, name string, isDir bool, exists func(string) bool) string {
	stem, ext := name, ""
	if i := strings.LastIndex(name, "."); !isDir && i > 0 {
		stem, ext = name[:i], name[i:]
	}
	p := remoteJoin(dir, name)
	for i := 1; exists(p); i++ {
		p = remoteJoin(dir, fmt.Sprintf("%s (%d)%s", stem, i, ext))
	}
	return p
}
