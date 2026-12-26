// Connection state as the UI shows it: one place for the colours and labels, so the sidebar,
// tabs, title bar, status bar and palette agree.
import type { Host } from "$bindings/hui/services/models";
import type { BadgeVariant } from "$lib/components/ui/badge";

/** reconnecting: lost, and hui is trying to bring it back (state/reconnect.ts). The rest come from the backend. */
export type Status = "idle" | "connecting" | "connected" | "lost" | "reconnecting";

export function asStatus(s: string | undefined): Status {
  return s === "connecting" || s === "connected" || s === "lost" || s === "reconnecting" ? s : "idle";
}

/** Text colour for a status dot (drawn with bg-current). */
export const STATUS_TEXT: Record<Status, string> = {
  idle: "text-muted-foreground",
  connecting: "text-warn animate-pulse",
  connected: "text-ok",
  lost: "text-bad",
  reconnecting: "text-warn animate-pulse",
};

export const STATUS_BADGE: Record<Status, BadgeVariant> = {
  idle: "default",
  connecting: "signal",
  connected: "ok",
  lost: "bad",
  reconnecting: "signal",
};

/** user@host[:port], the address a host connects to. */
export function addressOf(h: Pick<Host, "alias" | "user" | "hostName" | "port">, withPort = true): string {
  const user = h.user ? `${h.user}@` : "";
  const port = withPort && h.port && h.port !== 22 ? `:${h.port}` : "";
  return `${user}${h.hostName || h.alias}${port}`;
}
