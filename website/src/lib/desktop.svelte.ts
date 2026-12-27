// The windows on the computer's screen: which are open, their order and where they were dragged.
export const PROGRAMS = ["hui", "features", "download", "guide", "keys", "backdrops", "about"] as const;
export type Program = (typeof PROGRAMS)[number];
export const TITLES: Record<Program, string> = { hui: "hui", features: "Features", download: "Download", guide: "Guide", keys: "Keys", backdrops: "Backdrops", about: "About" };

class Desktop {
  /** Back to front. */
  open = $state<Program[]>(["hui"]);
  moved = $state<Partial<Record<Program, { x: number; y: number }>>>({});
  /** hui fills the screen. */
  wide = $state(false);
  front = $derived(this.open.at(-1));

  show(p: Program): void {
    if (this.front !== p) this.open = [...this.open.filter((o) => o !== p), p];
  }
  close(p: Program): void {
    this.open = this.open.filter((o) => o !== p);
  }
  /** A click in the taskbar: opens or raises it, and puts away the one in front. */
  toggle(p: Program): void {
    if (this.front === p) this.close(p);
    else this.show(p);
  }
}
export const desktop = new Desktop();

/** Lets a title bar drag its window, but never out of reach. */
export const drag = (p: Program) => (bar: HTMLElement) => {
  const down = (e: PointerEvent) => {
    const frame = bar.closest<HTMLElement>("[data-window]");
    const screen = bar.closest<HTMLElement>("[data-screen]");
    if (e.button || !frame || !screen || (e.target as Element).closest("button, input, a") || (p === "hui" && desktop.wide)) return;
    if (getComputedStyle(frame).position !== "absolute" || matchMedia("(max-width: 1000px)").matches) return;
    const from = desktop.moved[p] ?? { x: 0, y: 0 };
    const box = frame.getBoundingClientRect();
    const area = screen.getBoundingClientRect();
    const within = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    bar.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = within(m.clientX - e.clientX, area.left - box.right + 160, area.right - box.left - 160);
      const dy = within(m.clientY - e.clientY, area.top - box.top, area.bottom - box.top - 110);
      desktop.moved[p] = { x: from.x + dx, y: from.y + dy };
    };
    const end = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", end);
      bar.removeEventListener("pointercancel", end);
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
  };
  bar.addEventListener("pointerdown", down);
  return () => bar.removeEventListener("pointerdown", down);
};
