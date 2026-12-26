import { MediaQuery, SvelteDate } from "svelte/reactivity";
import { on } from "svelte/events";
import { seasonAt, type Season } from "$lib/season";
import { settings } from "$lib/state/settings.svelte";

const HOUR_MS = 3_600_000;

/** The season the window is decorated for, and whether anything in it may move right now. */
class SeasonState {
  #now = new SvelteDate();
  #focused = $state(true);
  #reduced = new MediaQuery("(prefers-reduced-motion: reduce)");

  /** null with the decoration switched off. */
  current = $derived.by<Season | null>(() => {
    if (settings.seasonal === "off") return null;
    return settings.season === "auto" ? seasonAt(this.#now) : settings.season;
  });

  /** hui sits open all day behind other windows; there it must not cost any battery. */
  get awake(): boolean {
    return this.#focused;
  }

  get still(): boolean {
    return this.#reduced.current;
  }

  /** Follows the clock and the window's focus until the returned function is called. */
  start(): () => void {
    this.#focused = document.hasFocus();
    const offFocus = on(window, "focus", () => (this.#focused = true));
    const offBlur = on(window, "blur", () => (this.#focused = false));
    const tick = setInterval(() => this.#now.setTime(Date.now()), HOUR_MS);
    return () => {
      offFocus();
      offBlur();
      clearInterval(tick);
    };
  }
}

export const season = new SeasonState();
