# General rules

Apply to **all** features, unless a feature file explicitly names an exception.

## Data
- ALL-01  The app MUST store hosts and tunnels in the same file as hop, so both programs see the same hosts.
- ALL-02  The app MUST make the hosts known to `ssh` and `scp` (include in `~/.ssh/config`).
- ALL-03  The app MUST store settings only locally per machine.
- ALL-04  The app MUST start without open tabs or connections.

## Security
- ALL-10  The app MUST NOT store passwords, 2FA codes or passphrases.
- ALL-11  The app MUST NEVER continue working with a server whose host key has changed.
- ALL-12  The app MUST NEVER type control characters from paths or server responses into a shell.
- ALL-13  The app MUST work without a local shell: terminals always run on the server.
- ALL-14  The app MUST NOT make files on the server briefly readable by others while writing.

## Behavior
- ALL-20  WHEN an action deletes data irreversibly, the app MUST ask first, with "Cancel" preselected.
- ALL-21  IF something fails, THEN the app MUST show a message with the reason.
- ALL-22  The app MUST show at all times where keystrokes go (status bar).
- ALL-23  The app MUST make every action reachable by keyboard (shortcut, leader or command palette).
- ALL-24  The app MUST apply settings changes immediately, without restart.

## Quality
- ALL-30  The app MUST run on Windows; macOS and Linux SHOULD run (untested).
- ALL-31  The app MUST be installable and updatable without admin rights.
- ALL-32  The app SHOULD respond without delay, even when a server is slow (e.g. no freezing during transfers).

## Open questions
- [ ] ALL-20 is not upheld when closing a files tab or the window, or when disconnecting: unsaved changes are lost without asking (see EDIT).

## History
- 2026-12-10  created (derived from version 0.2.0)
