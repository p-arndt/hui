# Glossary

| Term | Meaning |
|---|---|
| Host | A server entry with alias, address, user, port, optional jump host. Stored in the host file shared with hop. |
| Alias | Unique short name of a host, without spaces. |
| Connection | The one SSH connection to a host. All shells, files and tunnels of the host run over it. |
| Jump host | Intermediate server (ProxyJump) through which the connection to the target runs. |
| Host key | The key a server identifies itself with. Known keys are in `~/.ssh/known_hosts`. |
| Tab | A shell, a files tab or a remote editor. |
| Group | An area of the split view with its own tab bar. |
| Files tab | File tree + built-in editor of a host. At most one per host. |
| Built-in editor | Editor in the hui window, saves directly to the server. |
| Remote editor | An editor like `vim` that runs on the server in a tab. |
| Tunnel | Port forward, local (port here → target there) or remote (port there → target here). |
| Leader | Key (default `Ctrl+O`) after which the next key picks an action. |
| Exited | State of a tab whose connection or program is gone. The tab stays visible. |
| Lost | State of a host whose connection dropped unexpectedly. |
| Agent | An AI that works on the user's servers through an MCP client connected to hui. |
| MCP client | A program (e.g. Claude Code) that starts `hui mcp` and offers hui's tools to an agent. |
| Client | One connection of an MCP client, allowed by the user and named `<name> #<n>`. |
| Tool | One thing the agent can ask hui to do, e.g. `journal` or `run_command`. |
| Access level | How much the agent may do on a host: off, read, ask, trusted. Set per folder or host. |
| Request | An agent action waiting for the user's approval. |
| Approval style | How a request appears: as a card, or typed into a terminal tab. |
| Remembered command | An exact command the user allowed for a client session or permanently for a host. |
| Sensitive path | A file path that may hold secrets; reading it always needs approval. |
| Kill switch | Turns the agent interface off at once and aborts everything the agent is doing. |
