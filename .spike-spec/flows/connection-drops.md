# FLOW-03 – Connection drops

**Who:** User · **Goal:** Shells and tunnels are running again
**Start:** A host is connected, shells and tunnels are open

1. The connection drops (e.g. Wi-Fi gone).
2. App notices, marks the tabs as exited and reports "Connection lost" with Reconnect (CONN-07).
3. User clicks Reconnect or presses `Ctrl+Shift+R`.
4. App reconnects, opens the shells in the same tab and directory and restarts the tunnels (CONN-08) → **Goal reached**

## Branches
- 3a. WHEN the user does nothing, THEN the tabs stay as exited.
- 4a. IF a tunnel cannot start, THEN the reconnect still succeeds, and the tunnel shows the error (TUN-06).
- 4b. IF the sign-in needs input again (CONN-02) → continue at 4

## History
- 2026-12-10  created (derived from version 0.2.0)
