# hui – Features

> Desktop SSH client for your own servers: shells, files and tunnels per host in tabs, in one window.
> Shares hosts and SSH engine with the TUI **hop**.

| ID    | Feature          | Status | Summary | Spec |
|-------|------------------|--------|---------|------|
| HOST  | Managing hosts   | active | Create, edit, delete, pin, import from `~/.ssh/config` | [host](features/host.md) |
| CONN  | Connection       | active | One connection per host, sign-in, host keys, jump hosts, reconnect | [conn](features/conn.md) |
| SHELL | Shells           | active | Terminals in tabs, current directory, copy & paste | [shell](features/shell.md) |
| FILE  | Files            | active | File tree, rename, delete, move, upload and download | [file](features/file.md) |
| EDIT  | Editor           | active | Built-in editor saves directly on the server; alternatively an editor on the server | [edit](features/edit.md) |
| TUN   | Tunnels          | active | Local and remote forwards per host | [tun](features/tun.md) |
| WS    | Workspace        | active | Tabs, split view, sidebar, command palette | [ws](features/ws.md) |
| KEYS  | Keyboard         | active | Leader key, Esc Esc, Vim keys in lists | [keys](features/keys.md) |
| SET   | Settings         | active | Appearance, terminal, keyboard | [set](features/set.md) |
| UPD   | Updates          | active | Signed self-updates (Windows) | [upd](features/upd.md) |
| MCP   | Agent interface  | planned | MCP for AI agents via `hui mcp`: curated tools, access level per host, kill switch | [mcp](features/mcp.md) |
| APPR  | Approvals        | planned | Agent requests as card or in a terminal tab, timeout, remembered commands | [appr](features/appr.md) |
| AUD   | Agent activity   | planned | Log of every agent action, panel, host marks | [aud](features/aud.md) |

## Key flows
| ID | Flow |
|---|---|
| FLOW-01 | [First launch to first shell](flows/first-shell.md) |
| FLOW-02 | [Edit a file on the server](flows/edit-remote-file.md) |
| FLOW-03 | [Connection drops](flows/connection-drops.md) |
| FLOW-04 | [Unknown host key](flows/unknown-host-key.md) |
| FLOW-05 | [Install an update](flows/install-update.md) |
| FLOW-06 | [Let an agent look at a server](flows/agent-connect.md) |
| FLOW-07 | [Approve an agent command](flows/agent-approve.md) |

## Shared
[General rules](shared/general.md) · [Glossary](shared/glossary.md) · [Roles](shared/roles.md) · [Security review: agent interface](security-review.md)

No accounts (single-user app; permissions on the server are decided by the server). The only roles are the agent's access levels per host.
