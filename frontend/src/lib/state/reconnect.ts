// Brings lost connections back on their own: one attempt at a time per host, with growing pauses. It
// only decides when to try and when to give up; the workspace connects, shows the state and tells the
// user (ReconnectHost). It never starts anything that could ask for a password.
import type { RetryResult } from "$bindings/hui/services/index";

/** Pauses before each attempt, in ms; the last one repeats. */
export const PAUSES = [1_000, 2_000, 5_000, 10_000, 20_000, 30_000, 60_000];
/**
 * A server that hangs up during the login is either starting or has had enough of us. After this many
 * such attempts the pause is long enough to stay under what fail2ban and sshd count by default.
 */
export const DROPPED_LIMIT = 3;
export const DROPPED_PAUSE = 300_000;
/** A connection that goes again within this time goes on with the pauses it had reached. */
export const STEADY = 60_000;

/** Why the retries ended without a connection. */
export type StopKind = "answer" | "hostkey" | "denied" | "failed";

/** What the retries need from the workspace. */
export interface ReconnectHost {
  /** One attempt that asks nothing (SessionService.Retry). */
  retry(alias: string): Promise<Pick<RetryResult, "kind" | "error">>;
  /** Drops an attempt under way (SessionService.CancelRetry). */
  abort(alias: string): void;
  /** Retries for alias began, or ended without a connection. */
  waiting(alias: string, on: boolean): void;
  /** The connection is back. */
  restored(alias: string): void;
  /** Only the user can go on from here. */
  stopped(alias: string, kind: StopKind, error: string): void;
}

interface Retries {
  /** Index of the next pause. */
  step: number;
  /** Attempts in a row that the server hung up on. */
  dropped: number;
  lastTry: number;
  running: boolean;
  /** The connection went again before the attempt that brought it back was reported. */
  lostAgain: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

export class Reconnector {
  private byHost = new Map<string, Retries>();
  /** When a host last came back, and the pause it had reached. */
  private came = new Map<string, { at: number; step: number }>();

  constructor(
    private host: ReconnectHost,
    private random: () => number = Math.random,
  ) {}

  has(alias: string): boolean {
    return this.byHost.has(alias);
  }

  /** alias's connection was lost: try to bring it back. */
  start(alias: string): void {
    const known = this.byHost.get(alias);
    if (known) {
      known.lostAgain = known.running;
      this.host.waiting(alias, true);
      return;
    }
    const came = this.came.get(alias);
    const step = came && Date.now() - came.at < STEADY ? came.step : 0;
    const r: Retries = { step, dropped: 0, lastTry: 0, running: false, lostAgain: false };
    this.byHost.set(alias, r);
    this.host.waiting(alias, true);
    this.schedule(alias, r);
  }

  /** Someone else takes over: no more attempts. True if there were any. */
  end(alias: string): boolean {
    const r = this.byHost.get(alias);
    if (!r) return false;
    clearTimeout(r.timer);
    this.byHost.delete(alias);
    this.host.waiting(alias, false);
    return true;
  }

  /** The user does not want the connection back: no more attempts, and the one under way is dropped. */
  cancel(alias: string): void {
    const running = this.byHost.get(alias)?.running;
    if (this.end(alias) && running) this.host.abort(alias);
  }

  cancelAll(): void {
    for (const alias of [...this.byHost.keys()]) this.cancel(alias);
  }

  /** The machine woke up or is online again: the pauses start over, and every waiting host is tried now. */
  tryNow(): void {
    for (const [alias, r] of this.byHost) {
      if (r.dropped >= DROPPED_LIMIT && Date.now() - r.lastTry < DROPPED_PAUSE) continue;
      r.step = 0;
      if (r.running) continue;
      clearTimeout(r.timer);
      void this.attempt(alias, r);
    }
  }

  private schedule(alias: string, r: Retries): void {
    const pause = r.dropped >= DROPPED_LIMIT ? DROPPED_PAUSE : PAUSES[Math.min(r.step, PAUSES.length - 1)];
    r.step++;
    // Spread out, so many hosts behind one jump host do not all log in at the same moment.
    r.timer = setTimeout(() => void this.attempt(alias, r), pause * (1 + this.random() / 4));
  }

  private async attempt(alias: string, r: Retries): Promise<void> {
    r.running = true;
    r.lastTry = Date.now();
    let kind: string;
    let error: string;
    try {
      ({ kind, error } = await this.host.retry(alias));
    } catch (e) {
      kind = "failed";
      error = e instanceof Error ? e.message : String(e);
    }
    // Ended meanwhile: whoever did that has the connection now.
    if (this.byHost.get(alias) !== r) return;
    r.running = false;

    if (kind === "ok") this.came.set(alias, { at: Date.now(), step: r.step });
    if (kind === "ok" && !r.lostAgain) {
      this.byHost.delete(alias);
      this.host.restored(alias);
      return;
    }
    r.lostAgain = false;
    if (kind === "ok" || kind === "unreachable" || kind === "dropped") {
      r.dropped = kind === "dropped" ? r.dropped + 1 : 0;
      this.schedule(alias, r);
      return;
    }
    this.end(alias);
    if (kind !== "gone") this.host.stopped(alias, kind as StopKind, error);
  }
}
