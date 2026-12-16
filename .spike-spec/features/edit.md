# EDIT – Editor

**Status:** active · **Checked:** 2026-12-10

## Purpose
Change and save a file on the server directly, without downloading and re-uploading it.

## Core rules
- EDIT-01  WHEN the user clicks a file, the app MUST open it in the built-in editor with syntax highlighting.
- EDIT-02  IF a file is larger than 512 KiB or binary, THEN the app MUST NOT open it and instead offer the remote editor or the download.
- EDIT-03  WHEN the user saves (`Ctrl+S`, `:w` in Vim mode or the save button), the app MUST replace the file on the server and keep its permissions.
- EDIT-04  Saving MUST replace the file as a whole, so others never see a half-written file.
- EDIT-05  WHILE there are unsaved changes, the app MUST indicate this at the file name.
- EDIT-06  WHEN the user picks another file with unsaved changes, the app MUST ask: Save (preselected), Don't save, Cancel.
- EDIT-07  IF saving fails, THEN the editor MUST stay on the current file.
- EDIT-08  WHERE auto-save is on, the app MUST save 1 s after the last input without a message, and save instead of asking on file switch.
- EDIT-09  IF auto-save fails, THEN it MUST pause until a manual save succeeds.
- EDIT-10  WHEN the user picks the remote editor, the app MUST start the configured editor (default `vim`) with the file in a new tab on the server.

## Out of scope
- Multiple files at once in the built-in editor (one per files tab)
- Simultaneous editing by multiple people

---

## Details

### File types
- Detected by file name, e.g. YAML, JSON, Shell, Dockerfile, nginx, `.env`, Go, Python, SQL.
- `.env`, `.env.*`, `*.env`, `.properties` → key=value.
- `Dockerfile*` → Dockerfile.
- `*nginx*.conf` → nginx.

### Saving, edge cases
- Symlinks are written at the target; the link itself stays.
- In a read-only folder the file is overwritten directly (replacing not possible).
- The file's owner is kept if the server allows it.
- After saving, the app shows "Saved <name>" and reloads the folder.
- If the user picks a **folder**, the file stays open, without asking.

### Remote editor
- The editor command is used as configured; arguments like `nano -w` work.
- When the editor ends, the tab stays as exited.

## Open questions
- [ ] When saving, the app does not check whether the file on the server was changed in the meantime, and simply overwrites it. Warn?
- [ ] Unsaved changes are lost without asking when closing the files tab, when disconnecting and when closing the window. This contradicts the idea of EDIT-06. Ask everywhere?

## History
- 2026-12-10  created (derived from version 0.2.0)
