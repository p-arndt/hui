# FILE – Files

**Status:** active · **Checked:** 2026-12-10

## Purpose
Browse and manage a server's files like in VS Code, without `scp`.

## Core rules
- FILE-01  The app MUST have at most one files tab per host; opening it again MUST jump to it and, if given, switch to the folder.
- FILE-02  The files tab MUST start in the requested folder, otherwise in the host's start folder, otherwise in the home directory.
- FILE-03  The app MUST show folders first, then sorted by name; hidden files are hidden until the user shows them.
- FILE-04  WHEN the user deletes something, the app MUST name the full path, add "and everything in it" for folders, and point out "cannot be undone".
- FILE-05  IF names collide when uploading or moving, THEN the app MUST ask: Overwrite, Skip existing or Cancel (when moving only Overwrite or Cancel).
- FILE-06  WHEN a folder that did not exist before is uploaded and the upload fails, the app MUST remove the half-uploaded folder again.
- FILE-07  A download MUST be complete before the target file or folder appears under its real name.
- FILE-08  WHILE a transfer is running, the status bar MUST show the progress and offer Cancel.
- FILE-09  WHEN the user returns to the files tab after more than 10 s, the app MUST reload the visible folders.

## Out of scope
- Changing file permissions (chmod/chown)
- Syncing two servers directly with each other

---

## Details

### Actions
| Action | How | Result |
|---|---|---|
| Edit file | Click | built-in editor (EDIT) |
| File in remote editor | Double-click or Enter | new tab with e.g. `vim` |
| Rename | `F2` or menu | field in the row, name without extension preselected |
| New file / new folder | Menu or header | field in the row; a new file then opens in the editor |
| Delete | `Del` or menu | confirmation (FILE-04), folders are deleted with contents |
| Move | Drag row onto folder | not into itself and not into its own parent folder |
| Upload | Menu or drag from Explorer | onto folder → into it; onto file → into its folder; onto empty space → into the root folder |
| Download | Menu | file: save dialog; folder: folder picker |
| Download as archive | Menu | `<name>.tar.gz` |
| Enter path | Click on the root name | Enter goes there, Esc cancels |

### Input field in the row
- Enter accepts; Esc **or clicking away** cancels.
- An empty name cancels; a name with `/` is rejected, and the field stays open.
- New file: if the name already exists, that is an error.

### Transfers
- Folders are transferred via `tar` on the server if `tar` exists, otherwise file by file.
- Symlinks and special files are skipped on folder upload.
- A download folder whose name is already taken becomes `<name> (1)`, `(2)` …
- `/` cannot be downloaded as a folder or archive.
- When extracting, entries with absolute paths, `..` or backslashes are rejected; links and devices are never created.
- With multiple items, the app reports an error only if **all** fail, otherwise "Uploaded N items".
- Finished transfers disappear from the status bar after 2.5 s.

### Edge cases
- A folder that is not readable shows the error directly in the row; at the root folder with "Retry".
- Files tabs are not marked as exited on connection loss; actions then fail with "not connected".

## Open questions
- [ ] When uploading over an existing file, it is emptied first. If the upload fails, the file is **gone entirely**. Should the original be kept (as when saving in the editor)?
- [ ] Failed uploads and downloads are reported twice. One message is enough.
- [ ] Files tabs have no "Reconnect" button like shells. Align?
- [ ] Is the partial-success rule right ("error only if all fail"), or should each failed file be named?

## History
- 2026-12-10  created (derived from version 0.2.0)
