# hop

The SSH engine, host store and SFTP come from hop's `pkg/` (`github.com/p-arndt/hop`). Locally,
an uncommitted `go.work` (`go work init . ../hop`) points hui at the hop checkout next to it.

- When hui needs something from hop, change it in `../hop/pkg` and commit it there on its own
  (see `../hop/AGENTS.md`). Do not work around a missing hop feature inside hui.
- CI has no `go.work` and builds against the hop version in `go.mod`. Before pushing hui code
  that needs new hop code: push hop, then `go get github.com/p-arndt/hop@main` here (a
  pseudo-version, no hop release needed) and commit the bump with it.
- Before a hui release: release hop, then `go get github.com/p-arndt/hop@<tag>` here and commit the
  bump. A release never ships on a pseudo-version.
- Check without the workspace before releasing: `$env:GOWORK = "off"; just ci`.
