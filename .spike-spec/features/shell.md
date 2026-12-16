# SHELL – Shells

**Status:** active · **Checked:** 2026-12-10

## Purpose
Real terminals on the server, in tabs, that feel like a normal terminal.

## Core rules
- SHELL-01  WHEN the user opens a shell, the app MUST connect first if needed and then open the tab right after the active tab.
- SHELL-02  WHEN a start folder applies (requested or from the host), the shell MUST start there, without leaving the change in the shell history.
- SHELL-03  The app MUST NOT lose any output the server sends right after opening.
- SHELL-04  The app MUST track the shell's current directory, if the server reports it (OSC 7), and show it in the status bar.
- SHELL-05  WHEN text is selected, `Ctrl+C` MUST copy, otherwise send `^C`; `Ctrl+V` MUST always paste.
- SHELL-06  WHEN the user right-clicks, the app MUST copy the selection, or paste if nothing is selected.
- SHELL-07  The terminal MUST receive all keys except the app shortcuts (see KEYS), so `vim`, `tmux` and readline work.
- SHELL-08  WHEN a shell ends, the tab MUST stay, show the reason and offer "Reconnect".
- SHELL-09  The app MUST close a shell without asking.

## Out of scope
- Local shells on your own machine (ALL-13)

---

## Details

### What the current directory is used for
- Status bar and title
- "Files here" (`Ctrl+Shift+F`, leader `f`)
- "New shell here" and "Open files here" in the palette
- Reconnect (CONN-08)

### Edge cases
- Tab titles: `alias`, `alias (2)`, `alias (3)` … Numbers can repeat after closing.
- A start folder with control characters is rejected (ALL-12), with a warning.
- Directory reports with control characters are ignored.
- Links in the terminal open in the browser.
- Changed terminal settings apply immediately to open terminals too.

## Open questions
- [ ] `Ctrl+\` never reaches the shell (SIGQUIT), because it triggers the split view, even when nothing is split. Intended?
- [ ] The leader key (e.g. `Ctrl+B` for tmux) can never be sent to the shell. Is "leader twice = send key" needed?

## History
- 2026-12-10  created (derived from version 0.2.0)
