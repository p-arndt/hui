# SET – Settings

**Status:** active · **Checked:** 2026-12-10

## Purpose
Adjust appearance and terminal behavior per machine.

## Core rules
- SET-01  Settings MUST have four sections: Appearance, Terminal, Keyboard, About.
- SET-02  Every change MUST apply immediately, also to open terminals (ALL-24).
- SET-03  The app MUST clamp invalid values to the allowed range.
- SET-04  The terminal MUST always stay dark, even in the light theme.
- SET-05  IF a custom background image is missing, THEN the app MUST use the default background.
- SET-06  About MUST show the version, "Check for updates" and the path of the host file.

---

## Details

### Values
| Setting | Section | Default | Allowed |
|---|---|---|---|
| Theme | Appearance | dark | dark, light |
| Background | Appearance | aurora | aurora, dusk, contours, tide, nebula, ember, custom image, none |
| Custom image | Appearance | – | PNG, JPEG, WebP up to 2 MB |
| Panel transparency | Appearance | 60 | 0–100 in steps of 5, only in the dark theme |
| Sidebar | Appearance | activity | activity, compact |
| Font size | Terminal | 13 | 9–24 |
| Cursor | Terminal | block, blinking | block, bar, underline |
| History (lines) | Terminal | 10 000 | 500–100 000 |
| Remote editor | Terminal | `vim` | any; empty = `vim` |
| Auto-save | Terminal | off | |
| Leader | Keyboard | `Ctrl+O` | `Ctrl+O`, `Ctrl+Space`, `Ctrl+B`, off |
| Vim keys in lists | Keyboard | on | |
| Vim mode in editor | Keyboard | on | |

### Edge cases
- An image that is too large yields the hint "Try a smaller image".
- The accent color follows the background.
- Tapping the version five times quickly makes a bunny run (with reduced motion only a message).

## Open questions
- [ ] The settings text says Vim keys also apply in the palette; but there are only `Ctrl+J/K/N/P` there.

## History
- 2026-12-10  created (derived from version 0.2.0)
