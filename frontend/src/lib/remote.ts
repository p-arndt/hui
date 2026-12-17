// Building command lines for a remote POSIX shell, and the checks that keep them safe to type.
import { settings } from "$lib/state/settings.svelte";

/** POSIX single-quote a path for a remote shell command line. */
export function shq(s: string): string {
  return `'${s.replaceAll("'", `'\\''`)}'`;
}

/** The command line that follows path on the server, from the follow-command setting. */
export function followCommandFor(path: string): string {
  return `${settings.followCommand} ${shq(path)}`;
}

/** True for C0/DEL/C1 control bytes. Quoting does not help: the TTY/readline acts on them before the shell parses the line. */
export function hasControlChars(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) return true;
  }
  return false;
}

/** The last segment of a remote path; the path itself when it has none. */
export function basename(p: string): string {
  const parts = p.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? p;
}
