# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
