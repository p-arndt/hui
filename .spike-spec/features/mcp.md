# MCP – Agent interface

**Status:** planned · **Checked:** 2026-12-16

## Purpose
An AI agent (an external MCP client such as Claude Code) can look at and work on the user's servers through hui,
so the user doesn't have to run every command by hand, without the agent being able to do everything.

## Core rules

### Channel and clients
- MCP-01  The app MUST offer the agent interface only through the command `hui mcp` (MCP over stdio), which talks to the running app over a local channel that only the current OS user can open, from the moment it exists (not restricted afterwards).
- MCP-02  The app MUST NOT open a network port for the agent interface.
- MCP-03  The agent interface MUST be off by default; the user turns it on in Settings.
- MCP-04  WHILE the agent interface is on, Settings MUST show the line to add to an MCP client's configuration, with a copy button.
- MCP-05  IF the app is not running or the agent interface is off, THEN `hui mcp` MUST exit with a message that says which of the two it is and what to do.
- MCP-06  WHEN a new client connects, the app MUST ask the user to allow it (APPR-01), showing the name the client reports; until allowed, the client MUST get no tools and no data.
- MCP-07  The app MUST give every allowed client a name of the form `<client name> #<n>`, which appears in approval requests, the activity log and host marks.
- MCP-08  The user MUST be able to disconnect a single client; its running commands and transfers MUST then be aborted.
- MCP-09  IF 3 clients are already waiting for approval, or a client has not finished the MCP handshake within 10 s, THEN the app MUST close further or late connections without asking.

### Hosts and connections
- MCP-10  The agent MUST only see and use hosts whose access level is not "off" (ROLE-01 to ROLE-03).
- MCP-11  The agent MUST NEVER receive passwords, 2FA codes, passphrases, key files or their paths, nor local paths or details from the app's own errors.
- MCP-12  The agent MUST use the same connection as the user (CONN-01); it never signs in on its own.
- MCP-13  WHEN a tool needs a host that is not connected, the app MUST ask for approval to connect; sign-in prompts and host key checks then appear to the user as usual (CONN-02, CONN-05).
- MCP-14  WHEN the user disconnects a host, the app MUST abort the agent's running commands and transfers on it.

### Tools
- MCP-20  The app MUST offer the tools in the tool table (Details), and no others.
- MCP-21  For every tool except `run_command`, the app MUST build the command on the server itself from validated parameters; text from the agent MUST NOT reach a shell any other way.
- MCP-22  IF a parameter is invalid (e.g. a unit or container name with shell characters), THEN the app MUST reject the call without running anything.
- MCP-23  The app MUST run commands without a terminal and without input, with a time limit and an output limit (Details).
- MCP-24  IF a command exceeds the time limit, THEN the app MUST stop the process on the server (not only send it a signal it may ignore) and tell the agent.
- MCP-25  IF the output exceeds the limit, THEN the app MUST cut it and tell the agent how much was cut.
- MCP-26  IF a command waits for input (e.g. a sudo password), THEN it MUST fail instead of hanging, and the agent MUST learn that input was needed.
- MCP-27  Every command result MUST contain the exit code, the standard output and the error output separately.
- MCP-28  `read_file` MUST refuse binary files and files above the size limit, with a hint to use `download`.
- MCP-29  The agent MUST NOT have any tool that changes hosts, folders, access levels, remembered commands, tunnels or settings.

### Sensitive paths
- MCP-30  The app MUST treat a path as sensitive if any of its parts matches a built-in pattern (Details) or one of the user's own patterns, ignoring upper and lower case.
- MCP-31  The user MUST be able to add their own patterns for sensitive paths in Settings; the built-in patterns MUST NOT be removable.
- MCP-32  The app MUST decide on the resolved path (after `~`, `..` and symlinks), so a path cannot dodge a pattern.
- MCP-33  Tools that take a path (`list_dir`, `stat`, `read_file`, `tail_file`, `download`) MUST access the server's files directly (SFTP); a path from the agent MUST NEVER be part of a shell command, whatever the server's login shell is.
- MCP-34  `read_file`, `tail_file` and `download` MUST only read regular files; devices, pipes, sockets and everything below `/proc`, `/sys` and `/dev` MUST be refused.
- MCP-35  The app MUST read exactly the file it checked: resolving, checking and reading MUST NOT allow the file to be swapped in between (also not during the approval wait).
- MCP-36  IF in doubt whether a path is sensitive (it cannot be resolved), THEN the app MUST refuse it rather than read it.

### Transfers
- MCP-40  A transfer request MUST show the full local and remote path and the size.
- MCP-41  IF the target of a transfer already exists, THEN the request MUST say that it will be overwritten.

### Kill switch
- MCP-50  The app MUST offer a kill switch (shortcut, command palette and status bar).
- MCP-51  WHEN the user uses the kill switch, the app MUST immediately disconnect all clients, stop all running agent commands on the servers (MCP-24), abort transfers and connection attempts the agent started, decline all open requests and turn the agent interface off.
- MCP-52  WHEN the user turns the agent interface off in Settings, the app MUST do the same as the kill switch.

### Limits
Text from the agent is untrusted: it must not be able to hide things, flood the user or wipe the record.
- MCP-60  The app MUST reject a tool call whose text exceeds its limit (Details), without running anything.
- MCP-61  The app MUST close a client connection that sends a message larger than 1 MB.
- MCP-62  The app MUST run at most 2 agent commands per host at the same time; further calls MUST wait or fail, never pile up on the user's connection.
- MCP-63  IF the agent names a host that is not visible to it, THEN the error MUST NOT repeat the name it sent.
- MCP-64  IF a client makes more than 60 tool calls in one minute, THEN the app MUST reject further calls from it until the minute is over.

## Out of scope
- A chat or agent panel inside hui
- Running `hui mcp` without the app (headless, for automations)
- Commands with a terminal (PTY) or interactive input, except through the terminal approval style (APPR-20)
- Writing files on the server other than through `upload`
- Tools for systemd (`service_status`, `service_restart`): later version
- The agent changing hosts, tunnels or settings (MCP-29)

---

## Details

### Tools
Who may use which tool, and when it needs approval: [roles](../shared/roles.md).

| Tool | Does |
|---|---|
| `list_hosts` | Hosts visible to the agent: alias, folder, access level, connected or not |
| `host_info` | OS, kernel, uptime, load |
| `disk_usage` | Usage per file system |
| `memory` | RAM and swap |
| `processes` | Top N processes by CPU or memory |
| `ports` | Listening ports with process |
| `journal` | System log, optionally per unit, time range, number of lines |
| `tail_file` | Last N lines of a file |
| `docker_ps` | Containers with state |
| `docker_logs` | Logs of a container, number of lines, time range |
| `compose_ps` | Services of a compose project (by path) |
| `list_dir` | Entries of a directory |
| `stat` | Type, size, owner, permissions, modification time |
| `read_file` | Content of a text file |
| `download` | Copy a file or folder from the server to the local machine |
| `run_command` | Any command |
| `docker_restart` | Restart a container |
| `upload` | Copy a local file or folder to the server |

### Built-in sensitive paths
Matched against every part of the resolved path, ignoring case (MCP-30).

| Group | Patterns |
|---|---|
| Env files | `.env`, `.env.*`, `*.env`, `.envrc` |
| Keys and certificates | `*.pem`, `*.key`, `*_key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `id_*` (except `*.pub`), `ssh_host_*` (except `*.pub`) |
| Names that say it | `*secret*`, `*credential*`, `*password*`, `*passwd*`, `*token*` |
| Password stores and logins | `*.kdbx`, `/etc/shadow`, `/etc/gshadow`, `.htpasswd`, `.netrc`, `.pgpass`, `.my.cnf`, `.git-credentials`, `.npmrc`, `.pypirc`, `.vault-token` |
| Cloud and cluster configs | `.docker/config.json`, `.kube/config`, `/etc/kubernetes/*.conf`, `.aws/credentials`, `.config/gcloud/*`, `.azure/*`, `*.tfstate`, `*.tfvars` |
| Folders | everything below `/run/secrets`, `/etc/ssl/private`, `/etc/wireguard` and any `.ssh` (except `*.pub`, `known_hosts`, `authorized_keys`), `.gnupg` |
| Shell history | `.*_history`, `.histfile` |

### Limits
| What | Limit |
|---|---|
| Alias | 64 bytes |
| Reason | 300 characters, one line |
| Command | 4 KB |
| Path | 4 KB |
| Other text parameters | 256 bytes |
| One MCP message | 1 MB (MCP-61) |
| Agent commands per host at once | 2 (MCP-62) |
| Tool calls per client | 60 per minute (MCP-64) |

### Settings
| Setting | Default | Allowed |
|---|---|---|
| Agent interface | off | on, off |
| Approval timeout | 2 min | 30 s – 30 min |
| Command time limit | 60 s | 5 s – 10 min |
| Output limit per command | 64 KB | 8 KB – 1 MB |
| `read_file` size limit | 1 MB | 64 KB – 10 MB |
| Own sensitive paths | – | list of patterns |
| Approval style per level (APPR-20) | card | card, terminal |
| Remembering per level (APPR-30) | ask: off · trusted: permanent | off, session, permanent |
| Allow from notifications (APPR-44) | on (open question) | on, off |

### Edge cases
- A jump host's access level does not matter for connecting through it; the agent can only run tools on the jump host itself if its own level allows.
- A host the user deletes disappears from `list_hosts` at once; running agent commands on it are aborted.
- The agent can see the output of commands the user runs only if it runs them itself; it has no access to the user's shells.

## Open questions
- [ ] Should the agent see the address and user of a host, or only the alias? (Address helps with diagnosis, but tells the AI provider about the infrastructure.)
- [ ] Should tool output be marked to the agent as untrusted data (against prompt injection from logs and files)?
- [ ] `processes` shows full command lines, which may contain passwords passed as arguments. Show only the program name?
- [ ] The sensitive list is a deny list and will always have gaps. Switch to "ask for every file outside an allow list" (e.g. `/var/log`, `/etc` without the sensitive parts, the compose folders)?

## History
- 2026-12-16  created (planned, from brainstorming)
- 2026-12-16  security review ([security-review.md](../security-review.md)): path tools over SFTP only (MCP-33 to MCP-36), case-insensitive check of every path part and a wider built-in list (MCP-30), limits section (MCP-60 to MCP-64), connection limits (MCP-09), reliable stop on the server (MCP-24, MCP-51), no local details to the agent (MCP-11), socket private from the start (MCP-01)
