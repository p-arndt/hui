# WS – Workspace

**Status:** active · **Checked:** 2026-12-10

## Purpose
Keep many shells and files tabs open across several servers and switch between them quickly.

## Core rules
- WS-01  The app MUST show tabs in groups; each group has its own tab bar.
- WS-02  WHEN a tab is dragged to the outer edge (25 %) of a group, the app MUST split the group on that side; dragged to the middle, it goes into the group.
- WS-03  WHEN a tab moves between groups, its terminal including history MUST be kept.
- WS-04  WHEN a group becomes empty, it MUST disappear; the last group always stays.
- WS-05  The command palette MUST find all hosts, open tabs and actions by name.
- WS-06  WHERE the sidebar view "activity" is selected, the sidebar MUST show the open tabs grouped by host above the hosts.
- WS-07  The app MUST start empty (ALL-04), with focus in the host list on the first host.

## Out of scope
- Saving and restoring workspaces
- Multiple windows

---

## Details

### Splitting
- `Ctrl+\` splits to the right, `Ctrl+Shift+\` downward; both only if the group has at least 2 tabs.
- `Ctrl+Alt+←/→` switches the group.
- Areas can be shrunk down to 10 %.

### Command palette
- Without a search term: 8 hosts (connected first, then pinned, then most frequent, then alphabetical), the open tabs and actions.
- With a search term: at most 60 matches; per host additionally "Files on", "Tunnels on" and "Edit".
- Actions: New host, Import, Settings, Check for updates, Sidebar, New shell here, Files here, Disconnect/Reconnect, Close tab, Light/Dark.
- Esc returns focus to where it was before.

### Sidebar
- Show/hide: `Ctrl+Shift+B`, leader `b`, button in the title bar, or drag closed.
- Width 16–36 %, default 22 %.

### Empty state
Shows 5 hosts: pinned first, then most recently connected.

### Window
- Default size 1360×860, minimum 760×480.
- Double-click on the title bar maximizes.

## Open questions
- [ ] The window closes without asking, even with open shells and unsaved changes (see EDIT).
- [ ] Sidebar width is not saved, collapsed groups are. Align?

## History
- 2026-12-10  created (derived from version 0.2.0)
