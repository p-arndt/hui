# FLOW-02 – Edit a file on the server

**Who:** User · **Goal:** A changed file is saved on the server
**Start:** A shell is open

1. User presses `Ctrl+Shift+F`.
2. App opens the files tab in the shell's directory (FILE-01, SHELL-04).
3. User clicks a file.
4. App opens it in the built-in editor (EDIT-01).
5. User edits and presses `Ctrl+S`.
6. App replaces the file on the server (EDIT-03, EDIT-04) → **Goal reached**

## Branches
- 4a. IF the file is too large or binary (EDIT-02), THEN the user can pick the remote editor (EDIT-10) → goal in the remote editor
- 3a. IF another file has unsaved changes, THEN the app asks (EDIT-06) → continue at 4 or abort
- 6a. IF saving fails, THEN the file stays open (EDIT-07) → continue at 5

## History
- 2026-12-10  created (derived from version 0.2.0)
