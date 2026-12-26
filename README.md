<div align="center">
<p align="center">
  <img src="./assets/icon.png" alt="hui" width="128">
</p>

<h1 align="center">hui</h1>

**Every server you run, one window away.**

Double-click a host and you're in a shell. One shortcut and you're in its files. Click a file
and you're editing it *on the box*, highlighted, and `Ctrl+S` writes it back. Then jump to
the next host: every tab you left is still there, still connected.

*No new windows. No re-authenticating. No `scp` round trip to fix one line.*

hui is the desktop sibling of the TUI [**hop**](https://github.com/p-arndt/hop): the same hosts,
the same SSH engine and the same keyboard grammar, with a graphical interface on top.

[![Go](https://img.shields.io/badge/go-1.26-00ADD8?logo=go&logoColor=white)](go.mod)
[![Wails](https://img.shields.io/badge/wails-v3-df0000)](https://v3.wails.io)
[![Svelte](https://img.shields.io/badge/svelte-5-ff3e00?logo=svelte&logoColor=white)](frontend/package.json)
[![hop](https://img.shields.io/badge/core-hop%20v0.17.0-ff8a3d)](https://github.com/p-arndt/hop/releases/tag/v0.17.0)
[![Platforms](https://img.shields.io/badge/platforms-windows%20%7C%20macOS%20%7C%20linux-informational)](#-install)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[What it looks like](#-what-it-looks-like) · [hui and hop](#-hui-and-hop) · [Features](#-features) · [Install](#-install) · [Quick start](#-quick-start) · [Keys](#%EF%B8%8F-keys) · [Settings](#%EF%B8%8F-settings) · [Development](#%EF%B8%8F-development)

</div>

---

> [!NOTE]
> **hui is brand new.** Windows is where it is built and used every day; the macOS and
> Linux builds get far less testing. If something breaks or feels off,
> [open an issue](https://github.com/p-arndt/hui/issues).

## 🎬 What it looks like

<table>
<tr>
<td width="50%" valign="top">
  <img src="./assets/screens/shell.png" alt="A live shell on prod-web-1" width="100%"><br>
  <sub><b>A shell.</b> More shells on the same host share one connection.</sub>
</td>
<td width="50%" valign="top">
  <img src="./assets/screens/files.png" alt="The files of the same host, docker-compose.yml open in the built-in editor" width="100%"><br>
  <sub><b>Its files.</b> Click a file to edit it on the server, <code>Ctrl+S</code> to save.</sub>
</td>
</tr>
</table>

<sub>The hosts are invented: the screenshots are taken against hop's throwaway SSH server
(<code>just screens</code>).</sub>

## 🐇 hui and hop

hop is a terminal UI over your SSH fleet. hui is the same idea with a graphical interface,
for when you'd rather have a real editor, a file tree you can click and tabs you can drag.

|  | hop | hui |
| --- | --- | --- |
| Runs in | your terminal | its own window (Wails 3 + WebView) |
| SSH engine | pure Go (`x/crypto/ssh`) | **the same code**, imported from hop's `pkg/` |
| Hosts | `~/.ssh/hop.config` | **the same file**, so a host added in one shows up in the other |
| Terminal | a VT emulator drawn in cells | xterm.js |
| Files | SFTP browser, `$EDITOR` on the server | VS Code style tree, a built-in editor (CodeMirror) **or** `$EDITOR` on the server |
| Keys | leader `Ctrl+O`, double `Esc`, opt-in vim keys | **the same**, plus `Ctrl+Shift` shortcuts and a command palette |

You don't have to choose. Both read and write the same host file, so use hop over SSH or in
a tmux pane and hui on the desktop.

## ✨ Features

|  | |
| --- | --- |
| 🖥️ **Shells in tabs** | Real terminals (xterm.js) on a pure-Go SSH client. Several shells per host share one connection: no second handshake, no second 2FA prompt. |
| 📁 **VS Code style explorer** | A lazy file tree with indent guides, inline rename, new folder, delete, upload and download, keyboard driven like VS Code. |
| ✎ **An editor that saves to the server** | Select a file and edit it in place: syntax highlighting for YAML, JSON, shell, Dockerfile, nginx, `.env`, Go, Python, SQL and many more. Optional vim mode (`:w` saves). Writes are atomic and keep the file's permissions, and switching files never drops unsaved edits without asking. |
| 🧑‍💻 **…or your own editor** | One click runs `vim` (or whatever you set) *on the server* in a tab, for files too large or too binary for the built-in one. |
| ⇄ **Tunnels** | Local and remote forwards saved with the host, each named and set to start when it connects. **Tunnels** in the status bar lists them all to add, edit, start and stop; a host row shows the ports that are up. |
| 🔑 **2FA and passwords** | A dialog appears the moment the server asks. Nothing is stored. |
| 🔐 **Honest host keys** | An unknown key stops the connection and shows the fingerprint. A mismatch is always an error. |
| ⚡ **From anywhere** | A system-wide shortcut opens a small picker over whatever app you're in: type, `Enter`, and you're on that server. `hui prod-web-1` does the same from a script or a launcher. See [From outside the window](#from-outside-the-window). |
| 🗂️ **Picks up where you left off** | Optional: the tabs and splits you quit with come back on the next start, and each connects when you first look at it. |
| 🔁 **Reconnects by itself** | A dropped connection (sleep, another Wi-Fi, a server reboot) comes back on its own, with its shells and tunnels. hui never logs in with a password or accepts a host key unasked: then it stops, tells you, and one click (or `Ctrl+Shift+R`) takes it from there. |
| 🛰️ **ProxyJump & ProxyCommand** | Bastions and brokers work exactly as in your SSH config, through hop's engine. |
| 📍 **Always know where you are** | The status bar shows the host, the directory the shell is in (tracked over OSC 7), the tunnels, the latency, and **where your keys are going**. |
| 📈 **The server's pulse** | CPU and memory of the Linux server in front of you, in the status bar; hover for load, disk and uptime. Read from `/proc` over the open connection, with nothing installed on the server. |
| ⌨️ **Keyboard first** | A leader key, optional vim motions in every list, a command palette for everything else. See [Keys](#%EF%B8%8F-keys). |
| 📋 **Copy and paste like Windows Terminal** | `Ctrl+C` copies a selection (and is `^C` otherwise), `Ctrl+V` pastes, right-click copies or pastes. |
| 🎨 **Looks the part** | The *Console* design shared with [guckpg](https://github.com/p-arndt/guckpg): graphite or paper, backdrop art, frosted panels, an accent colour that follows the backdrop. |
| 📥 **SSH config import** | Pull hosts in from `~/.ssh/config`; a re-import refreshes, hand-added hosts are left alone. |

## 📦 Install

**Windows** (64-bit), in PowerShell:

```powershell
irm https://raw.githubusercontent.com/p-arndt/hui/main/install.ps1 | iex
```

The script downloads `hui_<version>_windows_amd64.zip` from the latest release, checks it
against the release checksums, puts `hui.exe` into `%LOCALAPPDATA%\Programs\hui`, adds hui to
the Start menu and your `PATH`, and starts it. No admin rights needed. To remove hui, delete that
folder and the Start menu entry.

By hand: unpack the zip from the
[latest release](https://github.com/p-arndt/hui/releases/latest) somewhere in your user folder and
start `hui.exe`. Keep it somewhere you can write without admin rights, because updates replace it
in place.

hui updates itself: it checks for a new release at start and every few hours, and **Check for
updates** in the command palette or in Settings asks right away. An update replaces `hui.exe` and
restarts hui. **What's new**, in the palette and under Settings → About, lists the changes of
every version.

**macOS** (Apple silicon, macOS 13 or newer):

```bash
curl -fsSL https://raw.githubusercontent.com/p-arndt/hui/main/install.sh | sh
```

The script downloads `hui_<version>_darwin_arm64.tar.gz` from the latest release, checks it
against the release checksums, puts `hui.app` into `/Applications` (`~/Applications` without
admin rights) and starts it. Updates work as on Windows: the updater replaces the binary
inside `hui.app`.

> [!NOTE]
> hui is not notarized by Apple. Installed through the script it starts normally. Unpacked
> from a browser download, macOS refuses it the first time; allow it under **System Settings
> → Privacy & Security → Open Anyway**, or run `xattr -dr com.apple.quarantine hui.app`.

**Linux** (x86-64, Ubuntu 24.04, Debian 13 or newer, or another distribution with
WebKitGTK 6.0):

```bash
sudo apt install libgtk-4-1 libwebkitgtk-6.0-4   # Fedora: gtk4 webkitgtk6.0, Arch: gtk4 webkitgtk-6.0
curl -fsSL https://raw.githubusercontent.com/p-arndt/hui/main/install.sh | sh
```

The same script puts the binary into `~/.local/bin` and hui into the application menu.
Updates replace that binary in place.

Other platforms, or the latest source, build it yourself. You need **Go**, **pnpm**,
[**just**](https://github.com/casey/just) and the **Wails 3 CLI**:

```bash
go install github.com/wailsapp/wails/v3/cmd/wails3@latest
winget install Casey.Just      # or: brew install just
```

```bash
git clone https://github.com/p-arndt/hui && cd hui
just build                     # -> bin/hui.exe (Windows), bin/hui elsewhere
just install                   # macOS: build hui.app and copy it to /Applications
```

On Windows the WebView2 runtime is already part of the system. On Linux, building
needs `libgtk-4-dev` and `libwebkitgtk-6.0-dev`; macOS needs the Xcode command
line tools.

> [!TIP]
> **Antivirus.** hui opens no local shell or pseudo-terminal: the terminal lives on the server,
> requested over SSH like PuTTY does. An unsigned binary downloaded in a
> browser may still get a SmartScreen warning the first time. That's about reputation, not a detection.

## 🚀 Quick start

1. Start hui. The host list has the keyboard: if you already use hop, your hosts are there.
   If not, **Import ~/.ssh/config** or **New host**.
2. `j` / `k` to a host, `Enter`. A shell opens in a tab (or the files, if you set it to:
   Settings → *Open hosts with*, or per host under Edit → Advanced). Type.
3. `Esc` `Esc` takes you back to the hosts; `Ctrl+Shift+F` opens the server's files, at the
   directory the shell is standing in.
4. Click a file to edit it, `Ctrl+S` to save it on the server.
5. `Ctrl+Shift+P` finds every host and action by name.

**Where things live**

| What | Where |
| --- | --- |
| Hosts and their tunnels | `~/.ssh/hop.config`, shared with hop, `Include`d from `~/.ssh/config` so `ssh` and `scp` know them too |
| Host keys | `~/.ssh/known_hosts` |
| Appearance and terminal settings | the app's WebView storage (Settings, `Ctrl+,`) |

## ⌨️ Keys

The terminal gets every key except the few below, so `vim`, `tmux` and readline on the server
keep working. Press `?` after the leader for the full card inside the app.

Every shortcut and leader key below is a default: **Settings → Keyboard** rebinds them by
pressing the new keys. A shortcut needs `Ctrl`, `Alt` or a function key, and plain `Ctrl+letter`
stays with the shell. Copy and paste, `Alt+1…9` and the list keys are fixed.

### keybindings.json

Settings keeps every rebinding in `keybindings.json`, next to the rest of hui's config
(`%APPDATA%\hui` on Windows, `~/Library/Application Support/hui` on macOS,
`~/.config/hui` on Linux). **Edit as JSON** in Settings → Keyboard opens it. A saved edit applies
at once, without a restart, and an entry hui cannot use is skipped and shown in Settings while
the rest still apply. Only what differs from the defaults belongs in it:

```jsonc
{
  "leader": "ctrl+b",                              // "" turns the leader off
  "tab.new-shell": "ctrl+shift+y",                 // replaces the default shortcut
  "tab.close": ["ctrl+shift+w", "f4"],             // several
  "tab.files": { "keys": [], "afterLeader": ["e"] } // no shortcut; leader, then e
}
```

Hover an action in Settings for its id. Comments and trailing commas are fine, but Settings
rewrites the file without them when you change a binding there.

### Anywhere

| Key | |
| --- | --- |
| `Ctrl+Shift+P` | command palette: hosts, tabs and actions by name |
| *not set* | pick a host from any app, see [below](#from-outside-the-window) |
| `Ctrl+Shift+T` · `Ctrl+Shift+W` | new shell on this host · close the tab |
| `Ctrl+Shift+F` | the files tab, at the shell's directory |
| `Ctrl+Shift+R` | reconnect a dropped host |
| `Ctrl+Shift+B` | hide / show the sidebar |
| `Ctrl+Tab` · `Alt+1…9` | next tab · tab *n* |
| `Ctrl+,` | settings |

### From outside the window

**Settings → General → Overlay shortcut** takes a shortcut that works system-wide while hui
runs. It has no default, so hui never takes a key from another app unasked. On Wayland the desktop
has the last word on the key.

| In the picker | |
| --- | --- |
| `Enter` | the tab you last used on that host, or a new one if none is open |
| `Shift+Enter` · `Ctrl+Enter` | a new shell · the files |
| `Esc` | back to the app you were in |

For the shortcut to work with the window closed, turn on **Settings → General → Keep running in the
background**: closing the window then leaves hui in the tray or menu bar only, not in the taskbar or
the Dock, connections included. **Start at login** starts it there.

The command line takes a host too, and hands it to the hui that is already running:

```bash
hui prod-web-1                          # as Enter in the picker
hui --files prod-web-1                  # its files
open -na hui --args prod-web-1          # macOS, where hui is not on the PATH
```

### The leader: `Ctrl+O`

As in hop, the leader does nothing on its own and has no timeout: a menu of what's possible
appears, and the next key picks. Any other key closes it, and nothing leaks to the shell.
Rebind it, or remove it, in Settings → Keyboard. With vim mode on, `Ctrl+O` in the editor
stays vim's jump back.

| after the leader | |
| --- | --- |
| `o` | the host list |
| `n` | another shell on this host |
| `f` | files, at the shell's directory |
| `w` / `q` | close the tab |
| `h` `l` · `←` `→` | previous / next tab |
| `1` … `9` | tab *n* |
| `Tab` | the tab you were on before (press again to come back) |
| `t` | this host's tunnels |
| `r` · `d` | reconnect · disconnect |
| `b` · `p` · `,` | sidebar · palette · settings |
| `?` | every key |

### In a terminal

| Key | |
| --- | --- |
| `Esc` `Esc` | the host list. The first `Esc` still reaches the shell, so vim loses nothing |
| `Ctrl+C` | copy the selection (`^C` when nothing is selected) |
| `Ctrl+V` · right-click | paste (right-click copies when something is selected) |

### In lists: hosts, the file tree

The arrow keys always work. `j` `k` `l` `h`, `gg` `G` and `Ctrl+D` `Ctrl+U` need vim mode
(Settings → Files → *Vim mode*), which also turns on vim in the editor.

| Key | Hosts | File tree |
| --- | --- | --- |
| `j` `k` · `↓` `↑` | move | move |
| `gg` `G` · `Ctrl+D` `Ctrl+U` | first / last · half a page | first / last · half a page |
| `l` | open the host's tab, or open the host | open a folder |
| `Enter` · `Ctrl+Enter` | open the host (shell or files, as set) · the other one | fold a folder · open a file in `vim` on the server |
| click a file | | edit it in the built-in editor |
| `h` | | fold, or jump to the parent |
| `/` · `Esc` | filter · back to the tab | · back to the hosts |
| `F2` · `Del` | | rename · delete |

The status bar always shows where your keys go: `Hosts`, `Files`, `Editor`, `Terminal`,
`Palette`, or `Leader` while it waits.

## ⚙️ Settings

`Ctrl+,`. Everything applies on the spot and is kept per machine.

| Tab | |
| --- | --- |
| **General** | reconnect automatically · reopen tabs on start · keep running in the background · start at login |
| **Appearance** | dark or light · backdrop art (or your own photo, or none) · how much of it shows through the panels; the accent colour follows the backdrop |
| **Terminal** | font size · cursor style and blink · scrollback · the editor run *on the server* (`vim`, `nano`, `hx` …) · the leader (`Ctrl+O`, `Ctrl+Space`, `Ctrl+B` or off) |
| **Files** | vim mode: vim in the built-in editor and vim motions in lists, off by default · auto save |

## 🛠️ Development

```bash
just dev      # hot reload: Go rebuilds on save, Vite HMR for the frontend
just build    # production binary in bin/
just ci       # go vet, go test, svelte-check, build
just screens  # retake the README screenshots (needs a hop checkout next to this one, and Edge or Chrome)
just          # every recipe
```

| Path | |
| --- | --- |
| `services/` | what the frontend calls: `HostService`, `SessionService` (connections, shells, tunnels, files), `DesktopService` (picker, tray, command line), `UpdateService`. Wails generates TypeScript bindings from these (`just bindings`) |
| `frontend/` | Svelte 5 + Tailwind v4 + shadcn-svelte. `src/lib/state/` holds the workspace store, `src/lib/keys.svelte.ts` the keyboard grammar |
| `internal/`, `tools/` | build info and release config; the release helpers `checksums`, `sign`, `wininfo` |
| `build/` | Wails packaging: icons, manifests, `config.yml` (whose dev commands call back into `just`) |

### Releases

Versions are cut with [stamp](https://github.com/p-arndt/stamp): `just note fixed "…"` records
changelog entries, `just release [patch|minor|major]` bumps `VERSION` (and
`build/config.yml`, `build/windows/info.json`), commits, tags and pushes. The tag starts
`.github/workflows/release.yml`, which runs `just dist` on Windows (the zip), on macOS
(`hui.app`, ad-hoc signed, in a tar.gz) and on Linux (the binary, desktop entry and icon in a
tar.gz), then writes `hui_<version>_checksums.txt` over all of them
(`just checksums`), signs it and publishes the release with stamp's notes.

The in-app updater ([`p-arndt/selfupdate`](https://github.com/p-arndt/selfupdate),
`services/update.go`) installs only releases whose checksums carry a valid Ed25519 signature
from a key in `internal/release`. The private key is the repository secret `HUI_SIGNING_KEY`
(the base64 seed); keep an offline backup. Losing it, or replacing the only public key, leaves
every installed hui unable to update. Rotate by adding the new public key next to the old one.

**How a shell works.** `SessionService` keeps one `*ssh.Client` per host. A shell is one more
channel on it with a pty; its output is batched (8 ms) and sent to the window as base64
events, and xterm.js draws it. Keys go back the same way. The first chunk waits until the
terminal has reported its size, so nothing the server prints early is lost.

The SSH engine, host store (hosts in `~/.ssh/hop.config`) and SFTP come from hop's `pkg/` as a
Go module dependency (`github.com/p-arndt/hop`, v0.14.1 or newer), pinned to a hop release in `go.mod`. To change
both at once, point hui at a hop checkout next to it with `go work init . ../hop` (not committed),
then release hop and bump the version here with `go get github.com/p-arndt/hop@<tag>`.

## 🙏 Built with

[Wails 3](https://v3.wails.io) · [Svelte 5](https://svelte.dev) · [xterm.js](https://xtermjs.org) ·
[CodeMirror 6](https://codemirror.net) · [shadcn-svelte](https://shadcn-svelte.com) ·
[`x/crypto/ssh`](https://pkg.go.dev/golang.org/x/crypto/ssh) · [`pkg/sftp`](https://github.com/pkg/sftp) ·
and everything hop is built on.

## 📄 License

[MIT](LICENSE) © 2026 p-arndt
