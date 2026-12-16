# Roles and permissions

Single source for "who may do what". Feature files don't repeat permissions, they refer here.

hui has no accounts: the user may do everything. The only role context is the **agent** (an allowed MCP client, MCP-06),
which gets an **access level per host**.

`✓` = allowed directly · `approval` = only after the user allows it (APPR) · `–` = not offered

---

## Agent access levels (per host)

| Level | Meaning |
|---|---|
| off | The host does not exist for the agent. Default. |
| read | The agent may look, but not change anything. |
| ask | Like read; the agent may also request changes, each needs approval. |
| trusted | Like ask; remembered commands run without asking (APPR-31). |

| Action | Feature | off | read | ask | trusted |
|---|---|---|---|---|---|
| See the host in `list_hosts` | MCP | – | ✓ | ✓ | ✓ |
| Connect the host if it is not connected | MCP | – | approval | approval | approval |
| `host_info`, `disk_usage`, `memory`, `processes`, `ports`, `journal` | MCP | – | ✓ | ✓ | ✓ |
| `docker_ps`, `docker_logs`, `compose_ps` | MCP | – | ✓ | ✓ | ✓ |
| `list_dir`, `stat` | MCP | – | ✓ | ✓ | ✓ |
| `read_file`, `tail_file` | MCP | – | ✓¹ | ✓¹ | ✓¹ |
| `download` | MCP | – | approval | approval | approval |
| `run_command` | MCP | – | – | approval² | approval² |
| `docker_restart` | MCP | – | – | approval | approval |
| `upload` | MCP | – | – | approval | approval |
| Change hosts, levels, remembered commands, tunnels, settings | MCP | – | – | – | – |

¹ approval for sensitive paths (ROLE-10) · ² a remembered command runs without asking, depending on the remembering setting of the level (APPR-30, APPR-31)

---

## Interplay
- ROLE-01  A host without its own access level MUST inherit the level of its folder; a host without either MUST be "off".
- ROLE-02  A host's own access level MUST win over its folder's level, in both directions.
- ROLE-03  For a host at "off", the agent MUST get the same answer as for a host that does not exist.
- ROLE-04  The app MUST store access levels with the hosts and folders in the host file shared with hop (ALL-01).

## Special rules
- ROLE-10  Reading or downloading a sensitive path (MCP-30) MUST need approval on every access level.
- ROLE-11  Only the user, in the app, MAY change access levels; the agent MUST NOT (MCP-29).
- ROLE-12  WHEN the user changes an access level, the change MUST apply to the next tool call, also for clients already connected.
- ROLE-13  WHEN a request is allowed, the app MUST check the host's access level again before acting; IF it was lowered in the meantime so the action is no longer offered, THEN the app MUST NOT act.

## Open questions
- [ ] Moving a host to another folder silently changes its inherited level, possibly upwards. Should the app warn when a move raises the level?

## History
- 2026-12-16  created for the agent interface (MCP)
- 2026-12-16  security review: level checked again after approval (ROLE-13)
