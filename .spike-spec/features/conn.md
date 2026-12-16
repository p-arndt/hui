# CONN – Connection

**Status:** active · **Checked:** 2026-12-10

## Purpose
Exactly one secure SSH connection per host, which signs in only once and comes back with one click after a drop.

## Core rules
- CONN-01  The app MUST hold exactly one connection per host; all shells, files and tunnels of the host MUST share it (no second sign-in, no second 2FA).
- CONN-02  WHEN the server asks a question (password, 2FA code …), the app MUST show a dialog; hidden inputs MUST be masked.
- CONN-03  WHEN a jump host asks, the dialog MUST name the jump host and not the target, so the jump host cannot pose as the target.
- CONN-04  WHEN the user cancels the sign-in dialog, the app MUST abort the whole connection attempt.
- CONN-05  IF the host key is unknown, THEN the app MUST stop and show the fingerprint (see FLOW-04).
- CONN-06  IF the host key has changed, THEN the app MUST refuse the connection, with no way to override.
- CONN-07  WHEN a connection drops, the app MUST notice within about 75 s, mark its tabs as exited and offer "Reconnect".
- CONN-08  WHEN the user reconnects, the app MUST reopen exited shells in the same tab and in the last directory and restart the tunnels that were running before.
- CONN-09  WHILE a host is connected, the status bar MUST show the latency (green < 80 ms, yellow < 250 ms, otherwise red).

## Out of scope
- Asking for passphrases of key files (that is what `ssh-add` is for)
- Multiple jump hosts in a list (`a,b`); chains only via aliases that have a jump host themselves
- Accepting changed host keys in the app

---

## Details

### Sign-in
Order: keys (ssh-agent + files) → server prompts (2FA) → password.

- Without a specified key file, the app tries the default keys (`id_ed25519`, `id_ecdsa`, `id_rsa`, `id_dsa`).
- A specified but broken key file is an error, with no fallback to the default keys.
- Password-protected key files are skipped, with a hint to `ssh-add`.
- Prompts and password: 3 attempts each.
- Sign-in has no time limit, because it may wait for the user. The connection setup itself aborts after 15 s.

### States of a host
```mermaid
stateDiagram-v2
  [*] --> Disconnected
  Disconnected --> Connecting: open shell, files or tunnel
  Connecting --> Connected: sign-in ok
  Connecting --> Disconnected: cancel or error
  Connected --> Lost: connection drops
  Connected --> Disconnected: user disconnects
  Lost --> Connected: Reconnect
  Disconnected --> Connected: Reconnect
```

### Jump host and ProxyCommand
- If both are set, the jump host wins.
- The jump host is first looked up as an alias, otherwise read as `[user@]host[:port]`.
- Chains: at most 10 hops; loops are detected.
- ProxyCommand runs without a shell; commands with shell characters (`| & ; < > ( ) $` …) are rejected.

### Disconnecting
- Disconnecting does not ask. The tabs stay as exited.
- Running tunnels are remembered so reconnect restarts them.
- When the app quits, all connections are disconnected.

## Open questions
- [ ] If both jump host and target are unknown, only one trust dialog appears. The second attempt fails with "not accepted", and the user must reconnect. Should there be two dialogs in a row?
- [ ] Reconnect is reachable inconsistently: leader `r` only for a lost host, palette only for exited tabs, `Ctrl+Shift+R` always (then reports "Reconnected" even if there was nothing to do). Unify?
- [ ] After a manual disconnect, a normal connect does not restore the tunnels, only reconnect does. Intended?
- [ ] On reconnect the `cd` command ends up in the shell history and stays visible; when opening a new shell it does not. Align?

## History
- 2026-12-10  created (derived from version 0.2.0)
