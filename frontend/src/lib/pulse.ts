// The server's pulse in words and levels. Pure; reading it is state/pulse.svelte.ts.

export type Level = "ok" | "warn" | "bad";

/** From where a share of the whole, in percent, is worth a look, and from where it is trouble. */
const LIMITS = { cpu: [70, 90], memory: [80, 92], disk: [85, 95] } as const;

export function levelOf(what: keyof typeof LIMITS, percent: number): Level {
  const [warn, bad] = LIMITS[what];
  return percent >= bad ? "bad" : percent >= warn ? "warn" : "ok";
}

/** A load of one per core means every core has work; above it, work waits. */
export function loadLevel(load: number, cores: number): Level {
  return levelOfRatio(load / Math.max(1, cores));
}
const levelOfRatio = (r: number): Level => (r >= 2 ? "bad" : r >= 1 ? "warn" : "ok");

export function percentOf(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0;
}

/** Seconds as the two largest units: "37 d 4 h", "4 h 12 min", "3 min". */
export function uptimeText(seconds: number): string {
  const min = Math.floor(seconds / 60);
  const h = Math.floor(min / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d} d ${h % 24} h`;
  if (h > 0) return `${h} h ${min % 60} min`;
  return min > 0 ? `${min} min` : "under a minute";
}
