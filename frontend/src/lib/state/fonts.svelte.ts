// The monospaced fonts of this computer, for the terminal's font setting.
import { DesktopService } from "$bindings/hui/services/index";
import { pageMeasure, isMonospaced, isUsable, likelyFont, type Measure } from "$lib/fonts";
import { cleanFontName } from "$lib/settings-file";

/** Fonts measured before the window gets a turn again: each one is read from disk first. */
const BATCH = 12;

export interface FontTrouble {
  /** Installed, but this process does not see it: WebView2 reads the system's fonts only once. */
  needsRestart: boolean;
  /** The installed font that was probably meant. */
  meant?: string;
}

class Fonts {
  /** Empty until they are read, and when the system does not tell. */
  monospaced = $state.raw<string[]>([]);
  #installed = $state.raw<string[]>([]);
  #loaded = $state(false);
  #loading = false;
  #measure: Measure | undefined;

  async load(): Promise<void> {
    if (this.#loading) return;
    this.#loading = true;
    try {
      const installed = (await DesktopService.Fonts().catch(() => null)) ?? [];
      this.#measure ??= pageMeasure();
      const found: string[] = [];
      for (const [i, name] of installed.entries()) {
        if (i % BATCH === BATCH - 1) await new Promise((r) => setTimeout(r));
        // A name the setting would change on its way in cannot be picked.
        if (cleanFontName(name) === name && isMonospaced(name, this.#measure)) found.push(name);
      }
      this.#installed = installed;
      this.monospaced = found;
      this.#loaded = true;
    } finally {
      this.#loading = false;
    }
  }

  /** Why the terminal does not show in the font called name; null when it does, or is not known yet. */
  trouble(name: string): FontTrouble | null {
    if (!name || !this.#loaded || !this.#measure || isUsable(name, this.#measure)) return null;
    const needsRestart = this.#installed.some((f) => f.toLowerCase() === name.toLowerCase());
    return { needsRestart, meant: needsRestart ? undefined : likelyFont(name, this.monospaced) };
  }
}

export const fonts = new Fonts();
