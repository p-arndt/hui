# FLOW-05 – Install an update

**Who:** User · **Goal:** The new version is running
**Start:** App reports a new version (UPD-03)

1. User clicks "Install".
2. App warns that shells and transfers will be closed (UPD-07).
3. User confirms.
4. App verifies and installs (UPD-05) and restarts → **Goal reached**

## Branches
- 4a. IF a verification fails, THEN the old version stays (UPD-06) and the app shows the error → abort

## History
- 2026-12-10  created (derived from version 0.2.0)
