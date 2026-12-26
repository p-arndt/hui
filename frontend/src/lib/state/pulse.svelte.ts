// The pulse of the host being looked at (StatusBar): CPU, memory and so on, read every few seconds.
import { SessionService, type Pulse } from "$bindings/hui/services/index";

export const POLL = 5_000;
/** The CPU share needs two readings, so the second one follows soon. */
export const SECOND = 1_000;
/** This many failed readings in a row, and the last good one is no longer shown. */
export const MISSES = 3;
/** A reading older than this is not shown when the host comes into view again. */
export const STALE = 15_000;

export class Pulses {
  byHost = $state<Record<string, Pulse>>({});
  private readAt = new Map<string, number>();

  /** Reads alias's pulse until the returned function is called, or the host turns out to have none. */
  watch(alias: string): () => void {
    let stopped = false;
    let second = false;
    let misses = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (Date.now() - (this.readAt.get(alias) ?? 0) > STALE) this.drop(alias);

    const read = async () => {
      let pause = POLL;
      try {
        const p = await SessionService.Pulse(alias);
        if (stopped) return;
        if (!p.supported) {
          this.drop(alias);
          return;
        }
        misses = 0;
        this.byHost = { ...this.byHost, [alias]: p };
        this.readAt.set(alias, Date.now());
        if (p.cpu < 0 && !second) {
          second = true;
          pause = SECOND;
        }
      } catch {
        if (stopped) return;
        if (++misses >= MISSES) this.drop(alias);
      }
      timer = setTimeout(() => void read(), pause);
    };
    void read();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }

  private drop(alias: string): void {
    this.readAt.delete(alias);
    if (!(alias in this.byHost)) return;
    const { [alias]: _, ...rest } = this.byHost;
    this.byHost = rest;
  }
}

export const pulses = new Pulses();
