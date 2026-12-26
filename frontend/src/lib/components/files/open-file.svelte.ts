// The file shown next to the tree. It follows the selection, except that a file with unsaved
// edits stays: moving to another file then asks first (`pending`).
import { toast } from "svelte-sonner";
import { SessionService } from "$bindings/hui/services";
import { errMsg } from "$lib/utils";
import { fileKind, type TreeNode } from "./format";
import { fromBase64, SVG, svgSource, type ShownImage } from "./image";
import { isDenied, SudoCancelled, SudoSave } from "./sudo-save.svelte";

/** While files are opened faster than this, as when arrowing through a folder, only the last is fetched. */
const LOAD_DELAY_MS = 120;

/** Larger files are not fetched before they are clicked. */
const AHEAD_MAX_SIZE = 128 * 1024;
/** A file fetched ahead is used only this long, so the editor never starts from old content. */
const AHEAD_MS = 2000;

export class OpenFile {
  node = $state<TreeNode | null>(null);
  text = $state<string | null>(null);
  error = $state<string | null>(null);
  /** The file as a picture. An SVG has its text as well, for the source view. */
  image = $state<ShownImage | null>(null);
  /** Shows an SVG's text instead of the picture. */
  source = $state(false);
  loading = $state(false);
  dirty = $state(false);
  saving = $state(false);
  /** text is only the end of a file too large to show whole; it can't be saved. */
  truncated = $state(false);
  /** The preview follows the file live (the follow command in a terminal) instead of showing it. */
  following = $state(false);
  /** A file the user moved to while this one had unsaved edits. */
  pending = $state<TreeNode | null>(null);
  /** The login may not write this file, as the last save has shown. Auto save then leaves it alone. */
  denied = $state(false);
  /** The question whether to save with sudo. */
  readonly sudo: SudoSave;
  /** Follow `pending` once the unsaved-changes question is answered (Follow from the menu). */
  private followPending = false;

  private seq = 0;
  private lastLoad = -Infinity;
  /** The file under the pointer, fetched before it is clicked. */
  private ahead: { path: string; at: number; text: Promise<string> } | null = null;

  constructor(
    private readonly alias: string,
    private readonly hooks: { onsaved: (node: TreeNode) => void },
  ) {
    this.sudo = new SudoSave(alias);
  }

  /** Called whenever the tree's selection moves. */
  follow(node: TreeNode | null): void {
    if (!node || node.path === this.node?.path) return;
    if (this.dirty) {
      if (!node.isDir) this.pending = node;
      return;
    }
    if (node.isDir) this.close();
    else this.load(node);
  }

  /** Follows node live in the preview, opening it first; asks about unsaved edits like follow(). */
  startFollow(node: TreeNode): void {
    if (node.path === this.node?.path) {
      if (this.dirty) toast.info(`Save ${node.name} before following it`);
      else this.following = true;
      return;
    }
    if (this.dirty) {
      this.pending = node;
      this.followPending = true;
      return;
    }
    this.load(node);
    this.following = true;
  }

  close(): void {
    this.seq++;
    this.node = null;
    this.showImage(null);
  }

  /** Swaps the shown picture and releases the one before. */
  private showImage(blob: Blob | null): void {
    if (this.image) URL.revokeObjectURL(this.image.url);
    this.image = blob && { url: URL.createObjectURL(blob), mime: blob.type, size: blob.size };
  }

  /** Switches an SVG between picture and source. text is the editor's current text, saved or not. */
  showSource(on: boolean, text: string): void {
    if (!on) this.showImage(new Blob([text], { type: SVG }));
    this.source = on;
  }

  /** Fetches a file the user is about to open. */
  prefetch(node: TreeNode): void {
    const { mode, size } = node.entry;
    // Regular files with content only: reading a pipe, a device or some of /proc blocks the server.
    if (!mode.startsWith("-") || size === 0 || size > AHEAD_MAX_SIZE) return;
    if (node.path === this.node?.path || fileKind(node.name, false) === "image") return;
    if (this.ahead?.path === node.path && Date.now() - this.ahead.at < AHEAD_MS) return;
    const text = SessionService.ReadText(this.alias, node.path);
    // load() reports the failure, if it comes to that.
    text.catch(() => {});
    this.ahead = { path: node.path, at: Date.now(), text };
  }

  load(node: TreeNode): void {
    const seq = ++this.seq;
    this.dirty = false;
    this.node = node;
    this.text = null;
    this.error = null;
    this.showImage(null);
    this.source = false;
    this.truncated = false;
    this.denied = false;
    this.following = false;
    this.loading = true;
    const now = Date.now();
    const ahead = this.ahead?.path === node.path && now - this.ahead.at < AHEAD_MS ? this.ahead.text : null;
    this.ahead = null;
    const wait = !ahead && now - this.lastLoad < LOAD_DELAY_MS ? LOAD_DELAY_MS : 0;
    this.lastLoad = now;
    setTimeout(async () => {
      if (seq !== this.seq) return;
      // The name only decides what is tried first; the content decides what is shown.
      const named = fileKind(node.name, false) === "image";
      try {
        if (named && (await this.loadImage(seq, node))) return;
        const text = await (ahead ?? SessionService.ReadText(this.alias, node.path));
        if (seq === this.seq) this.text = text;
      } catch (e) {
        if (seq !== this.seq) return;
        // Too large to show whole (typically a log): show its end instead. Asking ReadTail is
        // the size check, so nothing here depends on the wording of ReadText's error. Any
        // other failure (binary, permission) keeps ReadText's own message.
        try {
          const tail = await SessionService.ReadTail(this.alias, node.path);
          if (seq !== this.seq) return;
          if (tail.truncated) {
            this.text = tail.text;
            this.truncated = true;
            return;
          }
        } catch {
          if (seq !== this.seq) return;
        }
        try {
          if (!named && (await this.loadImage(seq, node))) return;
          this.error = errMsg(e);
        } catch (imageError) {
          if (seq === this.seq) this.error = errMsg(imageError);
        }
      } finally {
        if (seq === this.seq) this.loading = false;
      }
    }, wait);
  }

  /** Shows node as a picture. False when it is none; true also when another file has taken over. */
  private async loadImage(seq: number, node: TreeNode): Promise<boolean> {
    const { mime, data } = await SessionService.ReadImage(this.alias, node.path);
    if (seq !== this.seq) return true;
    if (!mime) return false;
    const bytes = fromBase64(data);
    this.showImage(new Blob([bytes], { type: mime }));
    if (mime === SVG) this.text = svgSource(bytes);
    return true;
  }

  /**
   * Writes text to the server; rejects when that failed, after a toast. If the login may not write
   * the file, it offers sudo and settles with the answer. quiet is for auto save: no success toast,
   * and no question the user did not cause.
   */
  save = async (text: string, quiet = false): Promise<void> => {
    const node = this.node;
    if (!node) return;
    if (quiet && this.denied) throw new Error("permission denied");
    this.saving = true;
    try {
      let how = "";
      try {
        await SessionService.WriteText(this.alias, node.path, text);
        this.denied = false;
      } catch (e) {
        if (!isDenied(e)) throw e;
        this.denied = true;
        if (quiet) throw e;
        await this.sudo.ask(node.path, text);
        how = " with sudo";
      }
      if (!quiet) toast.success(`Saved ${node.name}${how}`);
      this.hooks.onsaved(node);
    } catch (e) {
      if (!(e instanceof SudoCancelled)) {
        toast.error(`Could not save ${node.name}`, {
          description: quiet && isDenied(e) ? "You may not write this file. Save it yourself to use sudo." : errMsg(e),
        });
      }
      throw e;
    } finally {
      this.saving = false;
    }
  };

  /**
   * Answers the unsaved-changes question. `saveEditor` saves through the editor (which holds
   * the current text). "autosave" is auto save answering for the user; where it may not write, the
   * question goes to the user after all. Returns the path the tree should select afterwards.
   */
  async resolvePending(
    action: "save" | "autosave" | "discard" | "cancel",
    saveEditor: (quiet: boolean) => Promise<void>,
  ): Promise<string | null> {
    const next = this.pending;
    const follow = this.followPending;
    this.pending = null;
    this.followPending = false;
    if (!next) return null;
    const stay = this.node?.path ?? null;
    if (action === "cancel") return stay;
    if (action === "save" || action === "autosave") {
      try {
        await saveEditor(action === "autosave");
      } catch {
        if (action === "autosave" && this.denied) {
          this.pending = next;
          this.followPending = follow;
        }
        return stay;
      }
    }
    this.dirty = false;
    this.load(next);
    if (follow) this.following = true;
    return next.path;
  }
}
