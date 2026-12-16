# FLOW-07 – Approve an agent command

**Who:** User · **Goal:** A command the agent asked for has run on the server, and the agent has the result
**Start:** A connected client calls `run_command` on a host at level "ask"

1. App shows a card with client, host, full command and the agent's reason (APPR-01, APPR-02, APPR-10).
2. User reads the command and allows it with a click or `Ctrl+Enter` (APPR-12).
3. App runs the command without a terminal, within the time and output limits (MCP-23).
4. App returns exit code and output to the agent and records the call (MCP-27, AUD-01) → **Goal reached**

## Branches
- 1a. IF the command is remembered for this host or client, THEN the app runs it without a card (APPR-30, APPR-31) → continue at 3
- 1b. WHERE the level's approval style is "terminal", the app types the command into the tab `agent@<alias>` (APPR-20); the user presses Enter → continue at 4
- 2a. WHEN the user chooses "Always allow on <alias>", the app remembers the exact command (APPR-31, APPR-32) → continue at 3
- 2b. WHEN the user declines, the agent learns it, with the user's note if given (APPR-05) → abort
- 2c. IF nobody answers within the approval timeout, THEN the request counts as declined (APPR-04) → abort
- 3a. IF the command needs input or takes too long, THEN the app aborts it and tells the agent (MCP-24, MCP-26) → continue at 4
- 3b. WHEN the user uses the kill switch, everything is aborted and the interface turns off (MCP-51) → abort

## History
- 2026-12-16  created
