# APPR – Approvals

**Status:** planned · **Checked:** 2026-12-16

## Purpose
Every agent action that changes something or touches secrets reaches the user first, clearly and without getting in the way.

## Core rules

### Requests
- APPR-01  WHEN the agent requests an action that needs approval, the app MUST show a request with the client name (MCP-07), the host, the exact action (full command or full paths) and the reason the agent gives.
- APPR-02  The app MUST show the command in full and unshortened; every character outside printable ASCII that is not a letter MUST be made visible (control characters, line and paragraph separators, bidi marks, zero-width and other invisible characters, unusual spaces).
- APPR-03  Every approval MUST apply to exactly one execution, except remembered commands (APPR-30).
- APPR-04  IF a request is not answered within the approval timeout, THEN the app MUST treat it as declined and tell the agent "approval timed out".
- APPR-05  WHEN the user declines, the agent MUST learn that the user declined; the user SHOULD be able to add a short note that the agent receives.
- APPR-06  IF a client already has 5 open requests, THEN the app MUST decline further requests from it immediately.
- APPR-07  IF a client disconnects, THEN the app MUST remove its open requests.
- APPR-08  WHILE the app window is not in the foreground, the app MUST show a system notification for a new request and mark the window in the taskbar until it gets focus.
- APPR-09  IF 10 requests are open across all clients, THEN the app MUST decline further requests immediately.

### Card style
- APPR-10  WHERE the approval style of the host's level is "card", the app MUST show a request as a card that does not block the rest of the window.
- APPR-11  Open requests MUST collect in an inbox, oldest first, with the count in the status bar.
- APPR-12  On a card, "Decline" MUST be preselected; allowing MUST need a click or `Ctrl+Enter` while the card has focus.
- APPR-13  A keystroke in a terminal or the editor MUST NEVER answer a request.
- APPR-14  Requests that are not a single command (new client, connecting, transfers, sensitive paths, `docker_restart`) MUST always use the card style.
- APPR-15  The card MUST show host and action above the agent's reason; the reason MUST be shown as one line, at most 300 characters (MCP-60).
- APPR-16  The buttons MUST always be visible; IF the action does not fit in the card, THEN "Allow" MUST stay disabled until the user has scrolled to its end.
- APPR-17  WHEN cards move (one added or removed), the app MUST ignore clicks and `Ctrl+Enter` on the moved cards for 0.5 s, so a click cannot land on a request the user did not read.
- APPR-18  A settled card MUST leave a disabled placeholder for 1 s instead of vanishing at once.

### Terminal style
- APPR-20  WHERE the approval style of the host's level is "terminal", the app MUST open a shell tab `agent@<alias>` (or reuse it) and type the command there without pressing Enter.
- APPR-21  The app MUST NOT press Enter itself; the user runs the command by pressing Enter.
- APPR-22  IF the command contains line breaks or control characters, THEN the app MUST use the card style instead (ALL-12).
- APPR-23  WHEN the user deletes the line or closes the tab before running, the app MUST treat the request as declined.
- APPR-24  In the terminal style, a command MAY ask for input (e.g. a sudo password); the user answers it in the tab, and the agent never sees it (exception to MCP-26).

### Remembering
- APPR-30  WHERE remembering is "session" for the host's level, the card MUST offer "Allow for this client"; the command then runs without asking for that client until it disconnects.
- APPR-31  WHERE remembering is "permanent" for the host's level, the card MUST offer "Always allow on <alias>"; the command then runs without asking for every client.
- APPR-32  The app MUST remember only the exact command string, never a pattern.
- APPR-33  IF a command contains `;`, `&`, `|`, `` ` ``, `$(`, `>`, `<` or a line break, or starts `sudo`, `su` or `doas`, THEN the app MUST NOT offer to remember it.
- APPR-34  The host dialog MUST list the permanently remembered commands of the host, each one deletable.
- APPR-35  WHEN the user lowers the access level of a host or folder, the app MUST delete the permanently remembered commands of the affected hosts.
- APPR-36  A remembered command MUST still be logged and mark the host, like any other agent action (AUD).

### Answering from the notification
So the user does not have to bring hui up for every request, without turning a notification into a blind "yes".
- APPR-40  The notification (APPR-08) MUST offer "Decline" and "Open hui"; a click on the notification itself MUST bring hui to the front.
- APPR-41  The notification MAY offer "Allow" only for a single command, a connect or a sensitive path whose text is at most 60 printable ASCII characters, without repeated spaces and without `;`, `&`, `|`, `` ` ``, `$`, `>`, `<` or `\`; never for a new client, a transfer or `docker_restart`.
- APPR-42  IF the notification does not offer "Allow", THEN its text MUST say that the action can only be seen and allowed in hui.
- APPR-43  An answer from a notification MUST only count for a request that is still open and only once; a notification from before a restart MUST do nothing.
- APPR-44  WHERE "Allow from notifications" is off in Settings, the notification MUST offer only "Decline" and "Open hui".
- APPR-45  The app MUST check APPR-41 again when the answer arrives, not only when it shows the notification.

## Out of scope
- Approving from another device (phone)
- Approving several requests at once

---

## Details

### Answers to a request
| Answer | Effect | Agent learns |
|---|---|---|
| Allow | runs once | the result |
| Allow for this client | runs, remembered until the client disconnects | the result |
| Always allow on <alias> | runs, remembered for the host | the result |
| Decline (+ note) | nothing runs | "declined by user" + note |
| no answer | nothing runs | "approval timed out" |

### States of a request
```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> Allowed: user allows
  Open --> Declined: user declines
  Open --> Declined: timeout
  Open --> Removed: client disconnects / kill switch
  Allowed --> [*]
  Declined --> [*]
  Removed --> [*]
```

## Open questions
- [ ] Terminal style: how does the agent get the output (screen content from Enter until the prompt is back?), and how does it learn that the user edited the command before running it?
- [ ] Is "trusted" still worth its own level, now that remembering can be set per level?
- [ ] "Allow from notifications" (APPR-44): default on or off? Windows keeps notification data where other programs of the same user can read it, so such a program could forge an answer. It already has the user's rights, but it would make approving its own requests easy.
- [ ] Windows cannot take back a delivered notification: command and path stay in the Action Center. Leave the path out of notifications for sensitive files?

## History
- 2026-12-16  created (planned, from brainstorming)
- 2026-12-16  security review ([security-review.md](../security-review.md)): all hidden characters revealed (APPR-02), notification now a MUST with taskbar mark (APPR-08), global request cap (APPR-09), card layout and click guard (APPR-15 to APPR-18), answering from the notification (APPR-40 to APPR-45)
