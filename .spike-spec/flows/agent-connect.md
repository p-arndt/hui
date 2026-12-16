# FLOW-06 – Let an agent look at a server

**Who:** User · **Goal:** An MCP client (e.g. Claude Code) reads the logs of a staging host through hui
**Start:** Settings, agent interface off

1. User turns on the agent interface (MCP-03).
2. App shows the line for the MCP client's configuration (MCP-04).
3. User sets the folder "staging" to the access level "read" (ROLE-01).
4. User adds the line to the MCP client; the client starts `hui mcp`.
5. App asks whether to allow the new client (MCP-06).
6. User allows it; the app names it, e.g. `claude-code #1` (MCP-07).
7. Agent calls `list_hosts` and sees only the staging hosts (MCP-10, ROLE-03).
8. Agent calls `journal` on `staging-1`, which is not connected; the app asks for approval to connect (MCP-13).
9. User allows; sign-in runs as usual (CONN-02).
10. App runs the tool, returns the result, records it and marks the host (AUD-01, AUD-07) → **Goal reached**

## Branches
- 4a. IF hui is not running or the agent interface is off, THEN `hui mcp` says so (MCP-05) → abort
- 6a. WHEN the user declines the client, the client gets no tools → abort
- 8a. IF `staging-1` is already connected, THEN → continue at 10
- 9a. WHEN the user declines or cancels the sign-in, the tool call fails with the reason → abort

## History
- 2026-12-16  created
