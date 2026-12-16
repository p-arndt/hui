# FLOW-04 – Unknown host key

**Who:** User · **Goal:** The server is stored as trusted and connected
**Start:** First connection to a server

1. App stops and shows key type and fingerprint, with a copy button (CONN-05). "Cancel" is preselected.
2. User compares the fingerprint and picks "Trust and connect".
3. App connects again and stores the key only if the server shows the same fingerprint.
4. App performs the original action (shell, files or tunnel) → **Goal reached**

## Branches
- 2a. WHEN the user cancels → abort, nothing stored
- 3a. IF the server now shows a different key, THEN the app reports "possible key swap" → abort

## History
- 2026-12-10  created (derived from version 0.2.0)
