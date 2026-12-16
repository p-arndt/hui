# UPD – Updates

**Status:** active · **Checked:** 2026-12-10

## Purpose
hui keeps itself up to date, without admin rights and only with verified releases.

## Core rules
- UPD-01  The app MUST check for a new version at startup and every 4 h after that; developer builds never check.
- UPD-02  IF the background check fails, THEN the app MUST stay silent.
- UPD-03  WHEN a newer version is found, the app MUST report it once per version and session (with "Install") and show an update button in the title bar.
- UPD-04  WHEN the user checks manually, the app MUST show every result: up to date, error or developer build.
- UPD-05  The app MUST only install versions that are newer and whose checksums are signed with an embedded key.
- UPD-06  IF any verification step fails, THEN the app MUST NOT touch the installed version.
- UPD-07  WHEN the user installs, the app MUST first warn that open shells and transfers will be closed, and restart afterwards.
- UPD-08  WHILE the installation is running, the update dialog MUST NOT be closable.

## Out of scope
- Updates on macOS and Linux
- Going back to older versions

---

## Details

### Verification order
1. Is the version newer?
2. Checksum file and signature present?
3. Signature valid?
4. Download, checksum matches?
5. File not empty?
6. Only now: replace the program file.

### Time limits
Check: 20 s · Installation: 5 min

## Open questions
- [ ] If "Install" finds nothing newer after all, the app still restarts. Catch this?

## History
- 2026-12-10  created (derived from version 0.2.0)
