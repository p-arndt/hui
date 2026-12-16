# AUD – Agent activity

**Status:** planned · **Checked:** 2026-12-16

## Purpose
The user can see at any time what an agent is doing and has done, on which host, and who allowed it.

## Core rules
- AUD-01  The app MUST record every tool call of an agent: time, client, host, tool, parameters or command, decision, duration, exit code and size of the output.
- AUD-02  The decision MUST be one of: automatic (by access level), allowed, remembered, declined, timed out, aborted.
- AUD-03  The app MUST NOT record the output or file contents themselves.
- AUD-10  The app MUST cut every text field of a record (host, detail, error) to 256 bytes, so an agent cannot fill the log and push older records out.
- AUD-11  WHEN a command the user allowed has finished, the app MUST tell the user whether it worked; IF it failed, THEN with the first line of its error output, shown live and never written to the log file (AUD-03).
- AUD-04  The app MUST append the record to a log file in its config folder, one entry per line, which survives a restart.
- AUD-05  WHEN the log file grows beyond 10 MB, the app MUST start a new one and keep only the previous one.
- AUD-06  The app MUST offer an activity panel that shows the records, newest first, filterable by host and client, and can open the log file.
- AUD-07  WHILE an agent command or transfer runs on a host, the sidebar MUST mark the host as active.
- AUD-08  WHILE a client is connected, the sidebar MUST quietly mark every host it has used since connecting.
- AUD-09  WHILE the agent interface is on, the status bar MUST show it, with the number of connected clients and open requests (ALL-22).

## Out of scope
- Sending the log anywhere (syslog, server)
- Recording what the agent does outside hui

## Open questions
- [ ] The full `run_command` text goes into the log file (AUD-01), and commands can contain secrets (`mysql -p…`). Cut or mask it?

## History
- 2026-12-16  created (planned, from brainstorming)
- 2026-12-16  security review ([security-review.md](../security-review.md)): record fields capped (AUD-10); result of allowed commands shown to the user (AUD-11)
