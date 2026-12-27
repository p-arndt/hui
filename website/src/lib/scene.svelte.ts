// The backdrop and the light it is seen in, for the page and the hui window on it.
import { flushSync } from "svelte";
import { backgrounds, type Art } from "$lib/appearance";
import { artImage } from "$lib/components/art/art-image";

export const ARTS = backgrounds.filter((b): b is Art => b !== "none" && b !== "custom");
export const nameOf = (art: Art) => art[0].toUpperCase() + art.slice(1);
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* A private window: the choice lasts as long as the page. */
  }
}

class Scene {
  art = $state<Art>("aurora");
  dark = $state(true);
  /** The art as drawn now; null until the first one is ready. */
  image = $state.raw<HTMLImageElement | null>(null);
  #wanted = 0;

  start(): void {
    const art = ARTS.find((a) => a === recall("hui-backdrop")) ?? "aurora";
    void this.#show(art, recall("hui-theme") !== "light");
  }

  /** The new scene opens as a circle from where it was picked. */
  pick(art: Art, from?: MouseEvent): void {
    keep("hui-backdrop", art);
    void this.#show(art, this.dark, from);
  }
  toggleDark(from?: MouseEvent): void {
    keep("hui-theme", this.dark ? "light" : "dark");
    void this.#show(this.art, !this.dark, from);
  }

  async #show(art: Art, dark: boolean, from?: MouseEvent): Promise<void> {
    const turn = ++this.#wanted;
    const image = await artImage(art, dark);
    if (turn !== this.#wanted) return;
    const apply = () => {
      flushSync(() => Object.assign(this, { art, dark, image }));
      const root = document.documentElement;
      const [accent, neutrals] = __HUES__[art];
      root.classList.toggle("dark", dark);
      root.dataset.background = art;
      root.style.setProperty("--accent-h", String(accent));
      root.style.setProperty("--art-h", String(neutrals));
    };
    if (!from || !document.startViewTransition || calm()) return apply();
    // Picked with the keyboard there is no pointer; the button is where it happened then.
    const box = (from.currentTarget as Element | null)?.getBoundingClientRect();
    const x = from.clientX || (box ? box.x + box.width / 2 : innerWidth / 2);
    const y = from.clientY || (box ? box.y + box.height / 2 : 0);
    const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const change = document.startViewTransition(apply);
    change.ready.then(
      () =>
        document.documentElement.animate(
          { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
          { duration: 750, easing: "cubic-bezier(0.3, 0, 0.1, 1)", pseudoElement: "::view-transition-new(root)" },
        ),
      () => {}, // Skipped because another one started: the scene is applied all the same.
    );
  }
}
export const scene = new Scene();
