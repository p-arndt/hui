# Security

hui holds the keys to your servers, so security reports are welcome and taken seriously.

## Supported versions

Only the latest release gets fixes. hui updates itself, so a fix reaches every install
through the in-app updater; there are no backports to older versions.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Report it privately through
GitHub instead: [**Report a vulnerability**](https://github.com/p-arndt/hui/security/advisories/new)
on the repository's *Security* tab.

Include what you can of:

- the hui version (Settings, or the title bar) and the OS,
- what an attacker can do, and from where (a malicious server, a file on the server, another
  local user, a network position),
- the steps to reproduce it.

You get an answer within a week. Once a fix is released, the advisory is published and you
are credited, unless you'd rather not be.

If the problem is in the SSH engine, the host store or SFTP, it lives in
[hop](https://github.com/p-arndt/hop) (hui imports it from hop's `pkg/`); reporting it here is
fine, it gets fixed in both.

## What's in scope

Things hui promises, and a break of any of them is a vulnerability:

- **Host keys.** An unknown host key stops the connection until you accept its fingerprint;
  a changed key is always an error, never a prompt.
- **Secrets.** Passwords and 2FA answers are passed to the server and never stored or logged.
- **Updates.** The updater installs only releases whose checksums carry a valid Ed25519
  signature from a key built into hui.
- **The server is not trusted.** Output, file names and file contents from a server must not
  run code in hui's window or on your machine.

Out of scope: a server you connect to being compromised by itself, a local attacker who
already runs code as your user, and SmartScreen or Gatekeeper warnings on the unsigned
binaries.
