# TUN – Tunnels

**Status:** active · **Checked:** 2026-12-10

## Purpose
Forward ports between your own machine and a server, on and off with one click.

## Core rules
- TUN-01  A tunnel MUST be local (port here → target there) or remote (port there → target here), with bind address (default `127.0.0.1`), bind port, target address (default `localhost`) and target port.
- TUN-02  The app MUST store tunnels with the host in the shared host file (ALL-01).
- TUN-03  IF a host already has a tunnel of the same kind on the same bind address and the same port, THEN the app MUST reject the new one.
- TUN-04  WHEN the user starts a tunnel, the app MUST connect first if needed.
- TUN-05  The app MUST NOT start tunnels automatically on connect; only reconnect restarts the tunnels that were running before (CONN-08).
- TUN-06  IF the port is in use or the server refuses, THEN the app MUST show the error at the tunnel and as a message.
- TUN-07  WHEN a tunnel is deleted, the app MUST stop it first and require a second confirmation.
- TUN-08  The app MUST count running tunnels per host and show them in sidebar and status bar (⇄N).

## Out of scope
- Dynamic forwarding (SOCKS, `-D`)
- Unix sockets

---

## Details

### Inputs
- `*` as bind address means `0.0.0.0` (all interfaces).
- Ports 1–65535.

### States of a tunnel
```mermaid
stateDiagram-v2
  [*] --> Stopped
  Stopped --> Running: Start
  Stopped --> Error: start fails
  Running --> Stopped: Stop
  Running --> Remembered: connection gone or disconnect
  Remembered --> Running: Reconnect
  Running --> Error: listener dies
  Error --> Stopped: Stop (clears error)
```

### Opening the tunnel dialog
Leader `t` · host menu · tab bar menu · palette · click on ⇄N in the status bar.

## Open questions
- [ ] Tunnels cannot be edited, only deleted and recreated. Intended?
- [ ] An error on start is reported twice.
- [ ] Should there be a per-tunnel "start automatically on connect"?

## History
- 2026-12-10  created (derived from version 0.2.0)
