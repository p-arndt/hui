# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.6.0 - 2026-12-14

### Added

- A glass terminal has a Transparency slider: turned up, the background art or your own photo shows through clearly instead of blurred and dimmed
- See the desktop (Windows and macOS): the desktop shows through the window, blurred, while the chosen background and its accent colour stay on top as a veil

### Changed

- Settings → Appearance now holds everything about the look, including the terminal style, its transparency and See the desktop; Settings → Terminal keeps font, cursor and behaviour
- The selected host and the active open tab in the sidebar are raised like the active tab in the tab bar, instead of being marked with a bar at the side

## 0.5.0 - 2026-12-13

### Added

- Opening a shell shows its tab at once with a short connecting animation, which hands over smoothly to the terminal once the prompt arrives

### Changed

- A calmer, more deliberate look across the sidebar, tabs, top and status bars, settings and the start screen: tonal surfaces instead of outlines, a clearer type hierarchy, quieter keycaps and badges

### Fixed

- Open tabs in the sidebar can be reached with j/k and the arrow keys: Enter or l jumps into the tab, Delete closes it

## 0.4.0 - 2026-12-13

### Added

- Every IdentityFile line of a host is tried, including those from Host *, and a failed login says why no key was offered
- Every shortcut and leader key can be rebound in Settings → Keyboard by pressing the new keys, or in keybindings.json, which applies as soon as it is saved; rebound shortcuts work inside a terminal too
- The terminal has a Style setting: always dark, matching the app (light or dark, tinted by the background), or glass, where the background shows through.

### Changed

- The Glass slider is gone; panels have one fixed frosted look.
- The remote editor setting offers vim, nvim, nano, hx and other common editors to pick from, and still takes any command typed into it
- The sign-in dialog shows whether it unlocks a key on this computer or answers a question from the server

### Fixed

- Backgrounds, their accent colour and glass now work in light mode too, instead of only in dark mode.
- Hosts whose key has a passphrase now connect without a running ssh-agent: hui asks for the passphrase instead of failing with  attempted methods [none]
- Tooltips no longer pop up and stay on a button after the dialog it opened is closed.

## 0.3.0 - 2026-12-12

### Added

- File explorer: New file in the right-click menu, drag files and folders from your desktop into the tree to upload them, drag rows onto a folder to move them, and download whole folders (or any entry as .tar.gz). Folders travel as one tar stream over SSH when the host has tar, with a plain SFTP fallback; name clashes ask first, and running transfers can be cancelled from the status bar
- macOS: hui.app for Apple silicon, installed with install.sh, updates in place like on Windows
- Settings → About shows the running version. Tap it five times quickly and see what hops out

### Fixed

- Check for updates in Settings opens the update dialog in front of the settings instead of behind them

## 0.2.0 - 2026-12-10

### Added

- Auto save: the built-in editor can save a file a second after you stop typing (Settings → Terminal → Auto save)
- Split panes: drag a tab onto the edge of a pane to put tabs side by side or stacked, each pane with its own tab bar (Ctrl+\ and Ctrl+Shift+\ split from the keyboard)

### Changed

- Calmer sidebar: one-line host rows, with your open tabs listed above the hosts (Settings → Appearance → Sidebar turns that off)
- Settings are laid out in sections (Appearance, Terminal, Keyboard, About)

### Fixed

- Behind a ProxyJump, the sign-in dialog names the host that is actually asking for a password or code, so a jump host can no longer pose as the target
- Opening a shell in a directory whose name holds control characters no longer types them into the remote shell, where they could run a command
- Saving a file in the editor no longer leaves its content briefly readable by other users on the server, and the file keeps its owner

## 0.1.1 - 2026-12-10

### Added

- Windows releases: download the zip from GitHub Releases, hui updates itself from then on (signed, verified updates)

### Changed

- Reworked UI components: settings, host dialog, tunnels, file browser
- The accent colour follows the chosen background in dark mode

### Fixed

- The key card (?) failed to open
