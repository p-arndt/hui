# FLOW-01 – First launch to first shell

**Who:** User · **Goal:** A shell on a server is open
**Start:** hui is launched

1. App shows the host list with focus on the first host (WS-07).
2. User picks a host and presses Enter.
3. App connects (CONN-01) and asks for password or code if needed (CONN-02).
4. App opens the shell in the host's start folder (SHELL-01, SHELL-02) → **Goal reached**

## Branches
- 1a. IF the list is empty, THEN the app offers "Import ~/.ssh/config" (HOST-10) or "New host" → continue at 2
- 3a. IF the host key is unknown → FLOW-04, then continue at 4
- 3b. IF the host key has changed, THEN the app refuses (CONN-06) → abort
- 3c. WHEN the user cancels the sign-in (CONN-04) → abort

## History
- 2026-12-10  created (derived from version 0.2.0)
