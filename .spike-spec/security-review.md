# Security review – agent interface (MCP spike)

**Date:** 2026-12-16 · **Scope:** branch `spike/mcp`, uncommitted · **Method:** code reading and hand tracing, read only.
Nothing was run against a real server, a fish login shell or a real Windows toast.

Each finding links to the spec rules that now cover it. "Spec" = rule added or changed; the code still has to follow.

## Threat model

| Attacker | Can | Levels and approvals must hold? |
|---|---|---|
| The agent (confused, or prompt-injected through logs and files it reads) | only MCP tool calls | **yes**: this is the boundary the feature exists for |
| Another program of the same OS user (incl. an agent with its own shell) | read SSH keys, edit `agent.json`, read the notification store | no, it already has the user's rights; we only avoid making self-approval *easier* |
| Another OS user on the machine | nothing of the above | yes: socket and files are owner-only |

## Findings

| # | Severity | Finding | Verified | Spec |
|---|---|---|---|---|
| 1 | high (with fish / cmd.exe login shells) | Path tools build a shell string with POSIX quoting; sshd hands it to the login shell first, where `x';id #` breaks out → command runs at level read without approval | code ✓, exploit hand-traced | MCP-33 |
| 2 | high/medium | `tail_file` reads any file type: `/proc/<pid>/environ` leaks secrets without a card; `/dev/zero` or a FIFO ties up the server for 60 s; parallel calls exhaust the shared SSH connection | code ✓ | MCP-34, MCP-62 |
| 3 | medium | Sensitive paths are a base-name list with gaps (`/run/secrets/*`, host keys, `prod.env`, `.bash_history`, `.npmrc`, `terraform.tfstate`, …), case-sensitive | code ✓ | MCP-30, MCP-32, MCP-36, list in MCP Details |
| 4 | medium | A card can hide what it approves: long `reason` pushes the action off screen while Allow stays visible; long command with the payload below the fold; incomplete list of invisible characters | code | APPR-02, APPR-15, APPR-16, MCP-60 |
| 5 | medium | Card shift: the agent cancels a harmless request just before the click, and a dangerous one slides under the cursor | code | APPR-17 |
| 6 | medium | Huge aliases or errors rotate the activity log away and stall the UI | code | MCP-60, MCP-61, MCP-63, MCP-64, AUD-10 |
| 7 | low/medium | Timeout and kill switch only send SIGTERM; servers that ignore signals keep the process; a connect in flight survives the kill switch | code | MCP-24, MCP-51 |
| 8 | medium (same user) | The notification nonce is stored by Windows in a database the user can read; a local program could forge an "Allow" | not verified on device | APPR-41, APPR-44, open question in APPR |
| 9 | medium | "Allow" in a notification for a new client: any local program can call itself "Claude Code" | code | APPR-41, APPR-45 |
| 10 | low/medium | 120 ASCII characters are not sure to be fully visible in a notification | not verified on device | APPR-41, APPR-45 |

### Hardening

| Finding | Spec |
|---|---|
| Unlimited connections waiting for approval, no handshake timeout; open requests only capped per client | MCP-09, APPR-09 |
| Resolve, check and read are separate steps; a symlink can be swapped during the approval wait | MCP-35 |
| Level checked only before the approval wait | ROLE-13 |
| Levels keyed by alias in `agent.json`: a new host reusing an old alias inherits the level | ROLE-04 (already) |
| Socket permissions set after `Listen`, error ignored | MCP-01 |
| `processes` fallback shows full command lines | open question in MCP |
| Full `run_command` text in the activity log may contain secrets | open question in AUD |
| Host store errors may reveal local paths to the agent | MCP-11 |
| Windows cannot remove a delivered notification: command and path stay in the Action Center | open question in APPR |

### Confirmed fine

- The approved command is exactly the command that runs; request IDs are 128-bit random; every request is settled once.
- `journal`, `docker_logs`, `processes` build their commands safely (regex-bound parameters).
- Hosts at "off" and unknown hosts give identical errors; connect errors and host addresses do not reach the agent.
- No raw HTML rendering in the frontend.
- Tool calls block until the client is allowed (only the static tool list is visible before; MCP-06 deviation in the spike).
- The socket lives in the per-user config folder.

## Order of fixes

1. Path tools over SFTP, no shell (1, 2, resolve/read race).
2. Cap every agent string and the message size (4, 6).
3. Card layout and click guard (4, 5).
4. Restrict notification answers (8–10).
5. Wider, case-insensitive sensitive list (3).
6. Stop remote processes reliably (7).

## History
- 2026-12-16  created from the review of the spike
