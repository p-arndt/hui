# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.14.0 - 2026-12-28

### Added

- A terminal colour scheme named OS/2: the 16 colours of the old text mode, light grey on black.

### Changed

- The sidebar can be dragged much narrower, down to a rail of icons that opens to the whole list when you point at it. It keeps its width after a restart, no longer disappears while you drag it, and a grip shows where to pull.
- The terminal settings are split into colours, text and behaviour. The preview stays in sight while you change them, and colour schemes are picked from tiles that show their colours.

### Fixed

- The cursor keeps its shape when the terminal loses the keyboard: a bar or underline stays as it is, and a block turns hollow.

## 0.13.0 - 2026-12-27

### Added

- Docker on every host: Ctrl+Shift+D, or c after the leader, shows its Compose projects, the ones in trouble first, each with its containers, ports, CPU, memory and live logs in colour, of one container or all of them, with long lines wrapped or not. Open a shell inside, start, stop and restart, edit the compose file, pull and update a project, or click a port to open it in your browser through a tunnel.
- A lost connection comes back by itself, with its shells and tunnels, after sleep, a Wi-Fi change or a server reboot. If the server wants a password or its host key changed, hui stops and tells you. Settings → General → Reconnect automatically turns it off.
- Search a terminal and its scrollback with Ctrl+Shift+F, or / after the leader: every match is highlighted and counted, with case-sensitive and regex search.
- Images open right in the file explorer: PNG, JPEG, GIF, WebP, AVIF, SVG, BMP and ICO, fitted or at 100 %, and an SVG can still be edited as text.
- A file your account may not write can be saved with sudo; hui asks for the password only if the server wants one and never stores it.
- Settings → Terminal → Font lists the monospaced fonts installed on your computer, and says so when a font cannot be used instead of quietly showing the standard one.
- The status bar shows the CPU and memory of the Linux server you are looking at, with load, disk and uptime on hover, and nothing to install on the server. Settings → Server → Server load turns it off.

### Changed

- Every host now has a server icon instead of a dot, green while it is connected. In the sidebar a line runs from the host to its open tabs; it lights up when the connection stands and turns red when it is lost. Title bar and tabs only mention the connection when something is wrong with it.
- Files and folders open much faster in the explorer, above all on servers far away: a small file takes three round trips to the server instead of ten or more, what the pointer rests on is fetched before the click, and a folder seen before shows at once while it is read again.
- The files of a host open with Ctrl+Shift+E, as in VS Code, because Ctrl+Shift+F now searches the terminal. Settings → Keyboard changes either one.
- hui in the title bar is now a button with the hare and a menu: What's new, Check for updates and Settings. The current host and folder stand next to it as plain text.
- Menus are glass like the rest of the window: the background's colours shine through, they open more softly and the highlight glides from entry to entry.
- The terminal follows the light or dark theme by default, and in the light theme the terminal, files, settings and search take on the colour of the background. Settings → Terminal still has the always dark one.
- The title bar lines up: on macOS everything sits level with the window buttons, the search is in the middle of the window, and the host is only named while one of its tabs is open.

### Fixed

- The light theme stays light with a see-through window, also over a dark desktop, and a dark terminal in it stays readable.
- On macOS, a font you installed yourself gets the character width and line height that belong to it in the terminal.
- Two tabs of one host no longer get the same number after one in the middle was closed.
- Tabs open and close smoothly: the terminal no longer flashes while a new one opens, the other tabs and the host list glide aside, and a closed tab fades where it was instead of jumping to the left.
- What's new stays open after an update. On macOS the window loaded a second time right after the restart, which closed it again.

## 0.12.2 - 2026-12-26

### Added

- Install hui on Windows with one PowerShell command: `irm https://raw.githubusercontent.com/p-arndt/hui/main/install.ps1 | iex` puts it into your user folder, the Start menu and your PATH, without admin rights.

## 0.12.1 - 2026-12-26

### Changed

- A host under Open in the sidebar shows that it has a menu: it lights up under the pointer, and a click opens the same menu as a right-click.
- What's new opens by itself once after an update, instead of a small message that was easy to miss. Turn that off in the dialog or under Settings → About → Show what's new after an update.

### Fixed

- In Settings, the switch or field of a changed setting stays in line with the others instead of moving to the left.

## 0.12.0 - 2026-12-26

### Added

- A shortcut that opens hui from any app: a small overlay over whatever you are doing where you pick a host or an open tab. Enter goes to the tab you last used there, Shift+Enter opens a new shell, Ctrl+Enter the files. Off until you set it under Settings → General → Overlay shortcut.
- Name a host on the command line: `hui prod-web-1` opens it in the hui that is already running, `hui --files prod-web-1` opens its files.
- Settings → General → Keep running in the background: closing the window leaves hui in the tray or menu bar with its connections, and Start at login starts it there.
- Settings → General → Reopen tabs on start brings back the tabs and splits you quit with; each connects when you first look at it.
- What's new shows the changes of every version inside hui, with the ones your last update brought marked. A message offers it once after an update; later it is in the command palette and under Settings → About.

### Changed

- A calmer look: headings in normal case, host addresses only on the host you point at or have selected, a quieter status bar, and settings without boxes whose highlight glides from page to page.
- A photo of any size works as the window background or terminal image: hui scales a large one down itself instead of refusing it.
- The window needs about a third less memory: settings, terminal and editor load when they are first used, and the light behind the window is a small picture instead of a huge blurred layer.
- Playful winter: a big snowball stays where you leave it instead of rolling off and flattening the snowman. Throwing one at him still works.
- Starting hui a second time brings the open window to the front instead of opening another one.
- The command palette ranks letters in a row first, so db finds prod-db before build-box.
- The title bar shows the current host, its connection and its folder in one calm chip, and a click on hui opens What's new.

### Fixed

- Changing the background no longer stutters: the window, the previews in Settings and the accent colour switch at once, with a soft cross-fade.
- Dragging on the start screen or in the sidebar no longer selects its text.
- Searching the settings no longer hangs on the first letter.
- The seasonal scenes no longer stutter when the pointer sweeps over their figures or in a large window.

## 0.11.1 - 2026-12-26

### Changed

- Seasonal touches start out as Subtle: one small scene in the corner. The big playground is under Settings → Appearance → Seasonal touches → Playful.

## 0.11.0 - 2026-12-26

### Added

- Linux builds (x86-64): every release now ships one, install.sh installs it into your user folder with a menu entry, and hui updates itself there too.
- Seasonal scenes at the bottom of the window. Playful turns the start screen into a playground: roll snowballs in winter, grow a garden in spring, splash about at the beach in summer, whirl up leaves in autumn. Subtle keeps to one small vignette in the corner. With tabs open both move behind the host list. Settings → Appearance → Seasonal touches picks the style, turns them off or pins a season.
- Sixteen new illustrated backgrounds, each for dark and light mode with its own accent colour: Sakura, Forest, Synthwave, Eclipse, Dunes, Orbit, City, Snow, Abyss, Lanterns, Galaxy, Koi, Matrix, Lighthouse, Balloons and Prism.

### Changed

- Settings → Appearance shows all backgrounds in one compact grid next to a large preview, instead of a long list to scroll through.

## 0.10.0 - 2026-12-18

### Added

- An OS/2 theme: grey bevelled chrome, a navy title bar and notebook tabs in the look of OS/2 Warp, under Settings → General → Theme.

### Fixed

- A folder named like a built-in ("constructor", "toString") no longer breaks the host list.
- A hand edit of settings.json or keybindings.json is picked up even when the editor still held the file locked at the first look.
- keybindings.json: afterLeader with only refused keys keeps the default chord instead of clearing it, and the editor underlines the right entry for a wrong value type.
- settings.json and keybindings.json saved with a byte order mark load again, and a comma inside a string value (like "vim ,}") is no longer dropped.
- The host filter highlights the right letters in names with characters like İ.

## 0.9.0 - 2026-12-17

### Added

- Give a host folder its own jump host from the folder menu (Jump host…): hosts in it without their own ProxyJump connect through it, "none" opts a host out, and the host editor shows the inherited value. Plain ssh and VS Code use it too.
- Give a host or a folder a colour (Color in its menu) to mark its tabs, so a prod shell never looks like staging.
- Tunnels: a saved tunnel can have a name, can be edited, and can start whenever its host connects; a running one restarts when it is changed

### Changed

- Sidebar: a host with open tabs shows only in the Open block, not a second time under Pinned or its folder; it returns to its place when its last tab closes.
- Tunnels: Tunnels in the status bar lists every host's tunnels to start, stop, add and edit in one place, and the host's Edit dialog has the same list; a host row shows the ports that are up, warns when a tunnel failed, and opens that host's tunnels; the Tunnels dialog is gone

## 0.8.0 - 2026-12-16

### Added

- Open a host in VS Code (Remote-SSH) from its menu or the command palette (in the folder its shell is in), or a folder from the file explorer ([#9](https://github.com/p-arndt/hui/issues/9)).
- Settings → General → Open hosts with: Enter or a double-click on a host opens a terminal or its files, and Ctrl+Enter the other; a host can choose its own under Edit → Advanced

### Changed

- One Vim mode switch in Settings → Files turns on vim keys in the host list and file tree and vim in the editor; it is now off by default, so lists use the arrow keys and the editor edits like any other (#8)
- Settings and the two background images now live in settings.json and an images folder next to keybindings.json; hand edits apply while hui runs, and settings from older versions move over on first start
- Settings are regrouped by part of the app (General, Appearance, Sidebar, Terminal, Server, Keyboard, About), with a search field, a reset button on every changed setting and a live terminal preview

## 0.7.0 - 2026-12-15

### Added

- Colour schemes for the terminal: Catppuccin, Tokyo Night, Rosé Pine, Kanagawa, Gruvbox, Nord, Dracula, Solarized and more
- Copy and paste files and folders in the file explorer (Ctrl+C / Ctrl+V or the context menu), within a host or between hosts; dragging a row into another host's explorer copies it, and Ctrl while dragging copies on the same host
- Copy on select, hiding the mouse pointer while typing, and an adjustable scroll speed in the terminal
- Follow a file live in the file preview (tail -F by default, configurable in Settings), with a button to pop it out into its own tab; files over 512 KiB now preview their last 512 KiB read-only instead of refusing (#2)
- Host folders in the sidebar: create, rename and delete folders, drag hosts, folders and pinned hosts into your own order (or Alt+↑/↓), and pick manual, recent or A–Z order in Settings.
- Hosts have a Description, shown on a second line under the name in the sidebar and matched by the filter (#1)
- Hosts have a startup command (in the host dialog under Advanced), such as `tmux new -A -s main`, that every new shell on them runs (#4)
- On Windows, the desktop behind the window can be blurred (the new default), frosted with Acrylic, or shown sharp
- Pasting several lines into a shell that would run each one right away asks first
- See the desktop has a Window transparency slider: turned all the way up, the desktop shows through almost clearly
- Settings → Appearance lets you choose what a host row shows on its right side and on its second line: hostname, user@host:port, description, tags, group or nothing
- The terminal can have a background image of its own, with opacity, fit and position
- The terminal can use any font installed on your computer, with adjustable line height, letter spacing and padding

### Changed

- Settings opens as frosted glass over the window
- The terminal style and its glass transparency are back in Settings → Terminal, next to the colour scheme

### Fixed

- Hosts and tabs in the Open block of the sidebar have a context menu again: right-click or the ⋯ button on a host, right-click a tab to close it
- Opening a dropdown in a small window no longer shifts the whole app sideways
- See the desktop no longer turns the window grey while it has focus
- The host dialog fits the window: the fields scroll while Save stays visible, and Save with an error jumps to the first invalid field.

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
