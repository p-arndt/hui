// Drag and drop in the host sidebar. Pointer based, so it can feel like a sortable list: the row
// lifts and follows the pointer (an overlay), the list shows where it lands by moving the others
// aside (a live preview of the new order, animated by flip), and on release the overlay settles
// into the gap. HostList owns the list and the saving; this owns the gesture.
import type { DropTarget, Section } from "./sections";

export type Drag = {
  kind: "host" | "folder";
  /** The host alias or folder name. */
  id: string;
  pinned: boolean;
  /** The pressed element, measured when the drag starts. */
  el: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** Where the pointer holds the item, from its top left corner. */
  grabX: number;
  grabY: number;
  w: number;
  h: number;
  /** False until the pointer has moved a few px; until then a press is a click. */
  started: boolean;
  /** Host: a section key and the index among that section's other hosts. Folder: key
   *  "folders" and the index among the other folders. */
  target: DropTarget | null;
  /** The overlay settles here on release. */
  landing: { x: number; y: number } | null;
  /** The drop is being saved; the preview stays until the reload lands, so nothing jumps. */
  saving: boolean;
};

/** What the drag reads from the sidebar, as getters, so it always sees the current state. */
export interface DragHost {
  /** The list element (data-host-list) and the element that scrolls it. */
  list(): HTMLElement | null;
  scroller(): HTMLElement | null;
  /** False while filtering (FOLD-35): the list shows only part of each folder. */
  canDrag(): boolean;
  reduceMotion(): boolean;
  /** The sections as shown (with the preview) and as stored. */
  sections(): Section[];
  baseSections(): Section[];
  folderNames(): string[];
  baseFolderNames(): string[];
  isCollapsed(key: string): boolean;
  /** Saves the dropped folder at index among the others. */
  dropFolder(name: string, index: number): Promise<void>;
  /** Saves section s as it is shown (the dropped host already in place). */
  dropHosts(s: Section): Promise<void>;
}

export class SidebarDrag {
  current = $state<Drag | null>(null);
  /** The host being dragged, once the drag has started. */
  readonly host = $derived(
    this.current?.started && this.current.kind === "host" ? { alias: this.current.id, pinned: this.current.pinned } : null,
  );
  /** The folder being dragged, once the drag has started. */
  readonly folder = $derived(this.current?.started && this.current.kind === "folder" ? this.current.id : null);

  private raf = 0;
  /** A new target counts only once two frames agree, so a layout that reacts to the target
   *  cannot make it flip back and forth. */
  private candidate: DropTarget | null = null;

  constructor(private readonly side: DragHost) {}

  /** pointerdown on a host row or folder heading. */
  press(e: PointerEvent, kind: "host" | "folder", id: string, pinned: boolean): void {
    if (e.button !== 0 || !this.side.canDrag() || this.current) return;
    // The row's own buttons (the ⋯ menu) keep their click.
    if (kind === "host" && (e.target as HTMLElement).closest("button")) return;
    this.current = {
      kind,
      id,
      pinned,
      el: e.currentTarget as HTMLElement,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      grabX: 0,
      grabY: 0,
      w: 0,
      h: 0,
      started: false,
      target: null,
      landing: null,
      saving: false,
    };
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.cancel);
    window.addEventListener("keydown", this.onKey, true);
    window.addEventListener("blur", this.cancel);
  }

  /** Ends the drag without dropping (Escape, focus lost); a drop being saved is left alone. */
  cancel = (): void => {
    this.stopListening();
    if (this.current && !this.current.saving) this.current = null;
  };

  /** Removes the window listeners; for the component's teardown. */
  dispose(): void {
    this.stopListening();
  }

  private stopListening(): void {
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.cancel);
    window.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("blur", this.cancel);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.candidate = null;
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
  }

  private onPointerMove = (e: PointerEvent): void => {
    const d = this.current;
    if (!d || d.landing || d.saving) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.started) {
      if (Math.hypot(d.x - d.startX, d.y - d.startY) < 5) return;
      const r = d.el.getBoundingClientRect();
      d.grabX = d.startX - r.left;
      d.grabY = d.startY - r.top;
      d.w = r.width;
      d.h = r.height;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";
      getSelection()?.removeAllRanges();
      if (d.kind === "folder") {
        d.target = { key: "folders", index: Math.max(0, this.side.baseFolderNames().indexOf(d.id)) };
      } else {
        const s = this.side.baseSections().find((x) => x.items.some((i) => i.host.alias === d.id));
        if (!s) return this.cancel();
        d.target = { key: s.key, index: s.items.findIndex((i) => i.host.alias === d.id) };
      }
      d.started = true;
    }
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  };

  private onPointerUp = async (): Promise<void> => {
    const d = this.current;
    this.stopListening();
    if (!d) return;
    if (!d.started) {
      this.current = null;
      return;
    }
    swallowClick();
    // Settle the overlay into the gap, then save while the preview holds the new order.
    const r = this.side.list()?.querySelector<HTMLElement>("[data-ghost]")?.getBoundingClientRect();
    if (r && !this.side.reduceMotion()) {
      d.landing = { x: r.left, y: r.top };
      await new Promise((ok) => setTimeout(ok, 150));
    }
    d.saving = true;
    try {
      if (d.kind === "folder") await this.side.dropFolder(d.id, d.target?.index ?? 0);
      else {
        const s = this.side.sections().find((x) => x.key === d.target?.key);
        if (s) await this.side.dropHosts(s);
      }
    } finally {
      if (this.current === d) this.current = null;
    }
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !this.current?.started) return;
    e.preventDefault();
    e.stopPropagation();
    this.cancel();
  };

  /** Per frame while dragging: scroll near the edges, then move the target. */
  private frame = (): void => {
    this.raf = 0;
    const d = this.current;
    if (!d?.started || d.landing || d.saving) return;
    const scroller = this.side.scroller();
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      const edge = 40;
      let v = 0;
      if (d.y < r.top + edge) v = -Math.ceil((r.top + edge - d.y) / 3);
      else if (d.y > r.bottom - edge) v = Math.ceil((d.y - (r.bottom - edge)) / 3);
      if (v) scroller.scrollTop += v;
    }
    const t = this.hitTest(d);
    if (t && (t.key !== d.target?.key || t.index !== d.target?.index)) {
      if (this.candidate && this.candidate.key === t.key && this.candidate.index === t.index) d.target = t;
      this.candidate = t;
    } else this.candidate = null;
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Where the dragged item would land, measured as if it were not in the list. */
  private hitTest(d: Drag): DropTarget | null {
    const list = this.side.list();
    if (!list) return null;
    const cy = d.y - d.grabY + d.h / 2 - list.getBoundingClientRect().top;
    const ghost = list.querySelector<HTMLElement>("[data-ghost]");
    const gTop = ghost ? topIn(ghost, list) : Infinity;
    const gap = d.kind === "host" ? d.h + 2 : d.h + 8;
    const adj = (el: HTMLElement) => {
      const t = topIn(el, list);
      return t > gTop ? t - gap : t;
    };
    const wrap = (key: string) => list.querySelector<HTMLElement>(`[data-sec="${CSS.escape(key)}"]`);

    if (d.kind === "folder") {
      let index = 0;
      for (const name of this.side.folderNames()) {
        if (name === d.id) continue;
        const w = wrap(`g:${name}`);
        if (w && adj(w) + w.offsetHeight / 2 < cy) index++;
      }
      return { key: "folders", index };
    }

    // Pinned hosts stay in Pinned, the others out of it.
    const allowed = this.side.sections().filter((s) => s.pinned === d.pinned);
    if (!allowed.length) return null;
    let s = allowed[0];
    for (const c of allowed) {
      const w = wrap(c.key);
      if (w && adj(w) <= cy) s = c;
    }
    const others = s.items.filter((i) => i.host.alias !== d.id);
    // A collapsed folder takes the host at its end (FOLD-36).
    if (this.side.isCollapsed(s.key)) return { key: s.key, index: others.length };
    let index = 0;
    for (const it of others) {
      const el = list.querySelector<HTMLElement>(`[data-alias="${CSS.escape(it.host.alias)}"]`);
      if (el && adj(el) + el.offsetHeight / 2 < cy) index++;
    }
    return { key: s.key, index };
  }
}

/** Layout top inside list, ignoring transforms, so a flip in progress cannot make the target
 *  flicker. */
function topIn(el: HTMLElement, list: HTMLElement): number {
  let t = 0;
  let e: HTMLElement | null = el;
  while (e && e !== list) {
    t += e.offsetTop;
    e = e.offsetParent as HTMLElement | null;
  }
  return t;
}

/** A drag ends in a click on whatever is under the pointer; that click must not count. */
function swallowClick(): void {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
}
