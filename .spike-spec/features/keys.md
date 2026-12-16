# KEYS – Keyboard

**Status:** active · **Checked:** 2026-12-10

## Purpose
Everything by keyboard, with the same keys as hop, without taking keys away from the terminal.

## Core rules
- KEYS-01  WHEN the leader is pressed, the app MUST show a menu of the currently possible actions without a time limit; the next key picks.
- KEYS-02  WHILE the leader is waiting, keys MUST NOT reach the shell; an unknown key or Esc closes the menu.
- KEYS-03  WHILE a dialog is open, the app MUST ignore the leader.
- KEYS-04  WHERE Vim mode in the editor is on, `Ctrl+O` in the editor MUST stay Vim's "jump back".
- KEYS-05  WHEN Esc is pressed twice within 400 ms in the terminal, focus MUST move to the host list; the first Esc still reaches the shell.
- KEYS-06  WHERE Vim keys for lists are on (default), `j k gg G h l Ctrl+D Ctrl+U` MUST work in the host list and file tree.
- KEYS-07  The status bar MUST show where keys go: LEADER, HOSTS, FILES, EDITOR, TERMINAL or PALETTE (ALL-22).
- KEYS-08  WHEN nothing has focus, list keys MUST go to the host list.

---

## Details

### Everywhere
| Key | Action |
|---|---|
| `Ctrl+Shift+P` / `Ctrl+Shift+K` | Command palette |
| `Ctrl+Shift+T` · `Ctrl+Shift+W` | new shell on this host · close tab |
| `Ctrl+Shift+F` | Files, in the shell's directory |
| `Ctrl+Shift+R` | Reconnect |
| `Ctrl+Shift+B` | Sidebar |
| `Ctrl+Tab` · `Ctrl+Shift+Tab` | next · previous tab in the group |
| `Alt+1…8` · `Alt+9` | tab n · last tab |
| `Ctrl+\` · `Ctrl+Shift+\` | split right · down |
| `Ctrl+Alt+←/→` | switch group |
| `Ctrl+,` | Settings |

### After the leader (`Ctrl+O`, `Ctrl+Space`, `Ctrl+B` or off)
| Key | Action | only if |
|---|---|---|
| `o` | Host list | |
| `n` | new shell | |
| `f` | Files here | |
| `w` `q` | close tab | |
| `h` `l` `←` `→` | switch tab (in the group) | |
| `1`…`9` | tab n | |
| `Tab` | previous tab | |
| `t` | Tunnels | |
| `r` | Reconnect | host lost |
| `d` | Disconnect | host connected |
| `b` `p` `,` | Sidebar · Palette · Settings | |
| `?` | all keys | |

### Host list
| Key | Action |
|---|---|
| `Enter` · double-click | new shell |
| `Ctrl+Enter` | Files |
| `l` | the host's open tab, otherwise new shell |
| `/` | filter; Esc clears first, then leaves |
| Context menu key · `Shift+F10` | row menu |
| `Esc` | to the active tab |

## Open questions
- [ ] `Alt+9` = last tab, leader `9` = ninth tab. Align?
- [ ] Leader `h`/`l` appear in the menu as soon as there is more than one tab anywhere, but only act within the group.

## History
- 2026-12-10  created (derived from version 0.2.0)
