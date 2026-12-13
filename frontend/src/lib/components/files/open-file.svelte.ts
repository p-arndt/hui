// The file shown next to the tree. It follows the selection, except that a file with unsaved
// edits stays: moving to another file then asks first (`pending`).
import { toast } from "svelte-sonner";
import { SessionService } from "$bindings/hui/services";
import { errMsg } from "$lib/state/workspace.svelte";
import type { TreeNode } from "./format";

/** Small debounce so arrowing through a folder doesn't fetch every file. */
const LOAD_DELAY_MS = 120;

export class OpenFile {
  node = $state<TreeNode | null>(null);
  text = $state<string | null>(null);
  error = $state<string | null>(null);
  loading = $state(false);
  dirty = $state(false);
  saving = $state(false);
  /** A file the user moved to while this one had unsaved edits. */
  pending = $state<TreeNode | null>(null);

  private seq = 0;

  constructor(
    private readonly alias: string,
    private readonly hooks: { onsaved: (node: TreeNode) => void },
  ) {}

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

  close(): void {
    this.seq++;
    this.node = null;
  }

  load(node: TreeNode): void {
    const seq = ++this.seq;
    this.dirty = false;
    this.node = node;
    this.text = null;
    this.error = null;
    this.loading = true;
    setTimeout(async () => {
      if (seq !== this.seq) return;
      try {
        const text = await SessionService.ReadText(this.alias, node.path);
        if (seq === this.seq) this.text = text;
      } catch (e) {
        if (seq === this.seq) this.error = errMsg(e);
      } finally {
        if (seq === this.seq) this.loading = false;
      }
    }, LOAD_DELAY_MS);
  }

  /** Writes text to the server; rejects (after a toast) when that failed. quiet skips the success toast (auto save). */
  save = async (text: string, quiet = false): Promise<void> => {
    const node = this.node;
    if (!node) return;
    this.saving = true;
    try {
      await SessionService.WriteText(this.alias, node.path, text);
      if (!quiet) toast.success(`Saved ${node.name}`);
      this.hooks.onsaved(node);
    } catch (e) {
      toast.error(`Could not save ${node.name}`, { description: errMsg(e) });
      throw e;
    } finally {
      this.saving = false;
    }
  };

  /**
   * Answers the unsaved-changes question. `saveEditor` saves through the editor (which holds
   * the current text). Returns the path the tree should select afterwards.
   */
  async resolvePending(action: "save" | "discard" | "cancel", saveEditor: () => Promise<void>): Promise<string | null> {
    const next = this.pending;
    this.pending = null;
    if (!next) return null;
    const stay = this.node?.path ?? null;
    if (action === "cancel") return stay;
    if (action === "save") {
      try {
        await saveEditor();
      } catch {
        return stay;
      }
    }
    this.dirty = false;
    this.load(next);
    return next.path;
  }
}
