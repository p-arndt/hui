# HOST – Managing hosts

**Status:** active · **Checked:** 2026-12-10

## Purpose
The user maintains the list of their servers in one place, shared with hop.

## Core rules
- HOST-01  Every host MUST have a unique alias without spaces and an address; the port is 1–65535, empty means 22.
- HOST-02  IF an alias is already taken, THEN the app MUST reject creating or renaming with a message in the dialog.
- HOST-03  WHEN a host is renamed or edited, the app MUST keep tunnels, pin and usage statistics.
- HOST-04  WHEN a host is deleted, the app MUST ask first; open shells and tunnels keep running until they are closed.
- HOST-05  The host list MUST show pinned hosts first, then by frequency, then by last connection.
- HOST-06  WHEN the user filters, the app MUST show alias prefixes first, then partial matches in the alias, then matches in address, user, group or tags.
- HOST-07  WHEN a connection succeeds, the app MUST count it for sorting.

## Import from `~/.ssh/config`
- HOST-10  The app MUST read only `~/.ssh/config` and skip pattern entries (`*`, `?`).
- HOST-11  WHEN an alias is new, the app MUST create it (without an address, the alias is used as the address).
- HOST-12  WHEN an alias already exists, the app MUST update only the SSH fields (address, user, port, key, jump host, ProxyCommand) and keep group, tags, start folder and pin.
- HOST-13  The app MUST NOT change hosts that are not in `~/.ssh/config` during import.
- HOST-14  The app MUST also import local and remote forwards as tunnels; dynamic and socket forwards not.

## Out of scope
- Nesting hosts in folders (there is only one level of groups)
- Syncing hosts between machines

---

## Details

### Fields
| Field | Required | Note |
|---|---|---|
| Alias | yes | unique, without spaces |
| Address | yes | |
| User, Port | no | port empty = 22 |
| Key file | no | empty = ssh-agent + default keys |
| Start folder, Group, Tags | no | tags comma-separated |
| ProxyJump, ProxyCommand | no | |

### Edge cases
- Groups can be collapsed; when filtering, hosts in collapsed groups are shown too.
- A newly pinned host goes to the end of the pins.

## Open questions
- [ ] The order of pins cannot be changed. Intended?
- [ ] If a host with open tabs is renamed or deleted, reconnect and new shells of these tabs fail ("unknown host"). What should happen?
- [ ] The import reports new and updated hosts together as "Imported N hosts". Count separately?
- [ ] Unverified: does a repeated import read the old values instead of the new ones from `~/.ssh/config` because of the hop.config include?

## History
- 2026-12-10  created (derived from version 0.2.0)
