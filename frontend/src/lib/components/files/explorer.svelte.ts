// The state of one host's file explorer: a lazily listed tree, the selection, inline edits and
// the file operations. No DOM in here; the components render it and call its methods.
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { toast } from "svelte-sonner";
import { SessionService } from "$bindings/hui/services";
import type { FileEntry } from "$bindings/hui/services/models";
import { errMsg } from "$lib/utils";
import { joinPath, parentPath, type TreeNode } from "./format";

/** What a new inline name creates. */
export type CreateKind = "file" | "folder";
/** The answer to a name clash: replace, leave the clashing items out, keep both (a paste), or stop. */
export type ConflictChoice = "overwrite" | "skip" | "keep" | "cancel";
/** A clash waiting for the user: names already present in dir, for an upload, a move or a paste. */
export interface ConflictAsk {
  mode: "upload" | "move" | "copy";
  dir: string;
  names: string[];
  resolve: (choice: ConflictChoice) => void;
}

/** The last path segment of a local path, split on both / and \. */
const localName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
/** The last path segment of a POSIX remote path. */
const remoteName = (p: string) => p.slice(p.lastIndexOf("/") + 1);
/** A file or folder copied in some explorer, waiting to be pasted into this or another host. */
export interface CopiedItem {
  alias: string;
  path: string;
  name: string;
}
/** The copied item, shared by every explorer so a paste can land on another host. */
export const clipboard = $state<{ item: CopiedItem | null }>({ item: null });
/** The row being dragged and the explorer it came from, shared so a drop can land in another one. */
export const dragged: { item: CopiedItem | null; from: Explorer | null } = { item: null, from: null };

/**
 * Keeps the clipboard pointing at its item when that item, or a folder above it, is renamed or
 * moved to `to` on alias; with `to` null (deleted) the clipboard is cleared.
 */
function followCopied(alias: string, from: string, to: string | null): void {
  const item = clipboard.item;
  if (!item || item.alias !== alias) return;
  if (item.path !== from && !item.path.startsWith(from + "/")) return;
  if (to === null) clipboard.item = null;
  else {
    const path = to + item.path.slice(from.length);
    clipboard.item = { ...item, path, name: remoteName(path) };
  }
}

/** Toasts a failed transfer, except one the user cancelled (the status bar already says so). */
const transferError = (e: unknown) => {
  const msg = errMsg(e);
  if (!/cancelled/i.test(msg)) toast.error("Transfer failed", { description: msg });
};

/** A listing older than this is shown at once all the same, but read again in the background. */
const FRESH_MS = 2000;
/** The server's own no to a folder. Any other failure is the connection's and says nothing about it. */
const GONE = /not exist|no such|permission denied/i;

export class Explorer {
  /** Absolute path of the explorer root. "" until the first listing resolves home. */
  root = $state("");
  /** Directory path → its entries, sorted dirs first then by name. */
  readonly children = new SvelteMap<string, FileEntry[]>();
  readonly expanded = new SvelteSet<string>();
  readonly loading = new SvelteSet<string>();
  readonly errors = new SvelteMap<string, string>();
  showHidden = $state(false);
  selected = $state<string | null>(null);
  /** When the tree was last listed, to refresh it on return after a while. */
  loadedAt = 0;
  /** When each folder was last listed. */
  private readonly listedAt = new Map<string, number>();
  /** Listings started ahead of a click, for toggle() to join. */
  private readonly ahead = new Map<string, Promise<string | null>>();

  /** Inline edits: rename of an existing path, or a new file or folder inside a directory. */
  renaming = $state<string | null>(null);
  creatingIn = $state<string | null>(null);
  creatingKind = $state<CreateKind>("folder");
  editValue = $state("");

  /** Waiting for the delete confirmation. */
  toDelete = $state<TreeNode | null>(null);
  deleting = $state(false);

  /** Waiting for the name-clash dialog (see askConflict). */
  conflict = $state<ConflictAsk | null>(null);

  /** The tree flattened to the rows currently on screen. */
  readonly rows = $derived.by(() => {
    const out: TreeNode[] = [];
    const walk = (dir: string, depth: number) => {
      for (const entry of this.visible(dir) ?? []) {
        const path = joinPath(dir, entry.name);
        out.push({ path, name: entry.name, isDir: entry.isDir, depth, entry });
        if (entry.isDir && this.expanded.has(path)) walk(path, depth + 1);
      }
    };
    if (this.root) walk(this.root, 0);
    return out;
  });

  readonly selectedNode = $derived(this.rows.find((r) => r.path === this.selected) ?? null);

  readonly rootName = $derived(
    this.root === "/" ? "/" : (this.root.split("/").filter(Boolean).pop() ?? this.root),
  );

  constructor(
    private readonly alias: string,
    private readonly hooks: {
      /** The root moved to a new folder. */
      onroot: (path: string) => void;
      /** The selection moved (to a row, or to nothing). */
      onselect: (node: TreeNode | null) => void;
    },
  ) {}

  /** A folder's entries as shown (dotfiles only when asked), or undefined until it is listed. */
  visible(dir: string): FileEntry[] | undefined {
    const list = this.children.get(dir);
    return list && (this.showHidden ? list : list.filter((e) => !e.name.startsWith(".")));
  }

  select(path: string | null): void {
    this.selected = path;
    this.hooks.onselect(this.selectedNode);
  }

  /** The folder new things go into: the folder itself, a file's folder, or the root. */
  targetDir(node: TreeNode | null = this.selectedNode): string {
    if (!node) return this.root;
    return node.isDir ? node.path : parentPath(node.path);
  }

  // ---------- listing ----------

  /** Lists dir ("" = home). Returns the resolved path, or null when it failed. */
  async list(dir: string): Promise<string | null> {
    this.loading.add(dir);
    try {
      const [resolved, entries] = await SessionService.ListDir(this.alias, dir);
      const key = dir === "" ? resolved : dir;
      this.children.set(key, entries ?? []);
      this.errors.delete(key);
      this.listedAt.set(key, Date.now());
      return resolved;
    } catch (e) {
      this.errors.set(dir, errMsg(e));
      return null;
    } finally {
      this.loading.delete(dir);
    }
  }

  /** Lists a folder the user is about to open, unless that is done or under way. */
  prefetch(dir: string): void {
    if (this.children.has(dir) || this.loading.has(dir)) return;
    this.ahead.set(dir, this.list(dir).finally(() => this.ahead.delete(dir)));
  }

  /**
   * Reads a folder already on screen again when its listing is old. One that is gone shows why; when
   * the connection failed, the old listing stays.
   */
  private async freshen(dir: string): Promise<void> {
    if (this.loading.has(dir) || Date.now() - (this.listedAt.get(dir) ?? 0) < FRESH_MS) return;
    if ((await this.list(dir)) !== null) return;
    if (GONE.test(this.errors.get(dir) ?? "")) this.children.delete(dir);
    else this.errors.delete(dir);
  }

  /** Re-roots the explorer at dir ("" = home). */
  async openRoot(dir: string): Promise<void> {
    const known = this.children.has(dir);
    const resolved = known ? dir : await (this.ahead.get(dir) ?? this.list(dir));
    if (resolved === null) {
      if (dir !== "") toast.error(this.errors.get(dir) ?? `Cannot open ${dir}`);
      if (!this.root) this.root = dir || "/";
      return;
    }
    this.root = resolved;
    this.expanded.clear();
    this.select(null);
    this.loadedAt = Date.now();
    this.hooks.onroot(resolved);
    if (known) await this.freshen(dir);
  }

  goUp(): void {
    if (this.root && this.root !== "/") void this.openRoot(parentPath(this.root));
  }

  /** Reloads the root and every expanded folder, keeping the tree as it is. */
  async refresh(): Promise<void> {
    this.loadedAt = Date.now();
    await Promise.all([this.root, ...this.expanded].map((d) => this.list(d)));
  }

  async toggle(path: string, open = !this.expanded.has(path)): Promise<void> {
    if (!open) return void this.expanded.delete(path);
    this.expanded.add(path);
    if (this.children.has(path)) await this.freshen(path);
    else await (this.ahead.get(path) ?? this.list(path));
  }

  collapseAll(): void {
    this.expanded.clear();
  }

  // ---------- inline edits ----------

  startRename(node: TreeNode): void {
    this.creatingIn = null;
    this.renaming = node.path;
    this.editValue = node.name;
  }

  async startCreate(dir: string, kind: CreateKind = "folder"): Promise<void> {
    this.renaming = null;
    if (dir !== this.root) await this.toggle(dir, true);
    this.creatingIn = dir;
    this.creatingKind = kind;
    this.editValue = "";
  }

  get editing(): boolean {
    return this.renaming !== null || this.creatingIn !== null;
  }

  cancelEdit(): void {
    this.renaming = null;
    this.creatingIn = null;
  }

  /** Renames or creates; false while the name needs fixing (the field stays open). */
  async commitEdit(): Promise<boolean> {
    const name = this.editValue.trim();
    if (!name) return true;
    if (name.includes("/")) {
      toast.error("Names cannot contain /");
      return false;
    }
    try {
      if (this.renaming) {
        const from = this.renaming;
        const dir = parentPath(from);
        const to = joinPath(dir, name);
        if (to !== from) {
          await SessionService.Rename(this.alias, from, to);
          followCopied(this.alias, from, to);
          await this.list(dir);
          if (this.expanded.delete(from)) this.expanded.add(to);
          this.select(to);
        }
      } else if (this.creatingIn !== null) {
        const path = joinPath(this.creatingIn, name);
        if (this.creatingKind === "file") await SessionService.CreateFile(this.alias, path);
        else await SessionService.Mkdir(this.alias, path);
        await this.list(this.creatingIn);
        // Selecting the new file is what opens it: the selection drives the preview.
        this.select(path);
      }
      return true;
    } catch (e) {
      toast.error("Could not save the name", { description: errMsg(e) });
      return false;
    }
  }

  // ---------- file operations ----------

  async confirmDelete(): Promise<void> {
    const node = this.toDelete;
    if (!node) return;
    this.deleting = true;
    try {
      await SessionService.Remove(this.alias, node.path, node.isDir);
      followCopied(this.alias, node.path, null);
      // Move the selection to a neighbour so the keyboard keeps working.
      const i = this.rows.findIndex((r) => r.path === node.path);
      const next = this.rows[i + 1]?.depth === node.depth ? this.rows[i + 1] : this.rows[i - 1];
      await this.list(parentPath(node.path));
      this.select(next?.path ?? null);
      toast.success(`Deleted ${node.name}`);
      this.toDelete = null;
    } catch (e) {
      toast.error(`Could not delete ${node.name}`, { description: errMsg(e) });
    } finally {
      this.deleting = false;
    }
  }

  async download(node: TreeNode): Promise<void> {
    try {
      const saved = await SessionService.Download(this.alias, node.path);
      if (saved) toast.success(`Saved ${node.name}`, { description: saved });
    } catch (e) {
      transferError(e);
    }
  }

  async downloadArchive(node: TreeNode): Promise<void> {
    try {
      const saved = await SessionService.DownloadArchive(this.alias, node.path);
      if (saved) toast.success(`Saved ${node.name}.tar.gz`, { description: saved });
    } catch (e) {
      transferError(e);
    }
  }

  /** Lets the user pick files or a folder on this machine, then uploads them into dir. */
  async pickUpload(dir: string, folder: boolean): Promise<void> {
    try {
      const picked = folder
        ? [await SessionService.PickUploadFolder(dir)]
        : ((await SessionService.PickUploadFiles(dir)) ?? []);
      await this.uploadPaths(dir, picked.filter(Boolean));
    } catch (e) {
      toast.error("Could not upload", { description: errMsg(e) });
    }
  }

  /**
   * Uploads local files and folders into dir: asks about names already there, then copies,
   * refreshes dir and shows it expanded. Shared by the pickers and OS drag and drop.
   */
  async uploadPaths(dir: string, localPaths: string[]): Promise<void> {
    if (localPaths.length === 0) return;
    const names = localPaths.map(localName);
    try {
      const taken = new Set((await SessionService.Existing(this.alias, dir, names)) ?? []);
      let paths = localPaths;
      if (taken.size > 0) {
        const choice = await this.askConflict("upload", dir, names.filter((n) => taken.has(n)));
        if (choice === "cancel") return;
        if (choice === "skip") paths = localPaths.filter((_, i) => !taken.has(names[i]));
        if (paths.length === 0) return;
      }
      let n = 0;
      try {
        n = await SessionService.UploadPaths(this.alias, dir, paths);
      } finally {
        // Also after a failure or cancel: some items may have arrived.
        await this.list(dir);
        this.reveal(dir);
      }
      if (n > 0) toast.success(`Uploaded ${n} item${n === 1 ? "" : "s"}`);
    } catch (e) {
      transferError(e);
    }
  }

  /** Moves src (a file or folder) into dstDir, after asking about a name clash. */
  async moveInto(src: string, dstDir: string): Promise<void> {
    if (!this.canMove(src, dstDir)) return;
    const name = remoteName(src);
    try {
      const taken = (await SessionService.Existing(this.alias, dstDir, [name])) ?? [];
      let overwrite = false;
      if (taken.length > 0) {
        const choice = await this.askConflict("move", dstDir, [name]);
        if (choice !== "overwrite") return;
        overwrite = true;
      }
      const to = await SessionService.Move(this.alias, src, dstDir, overwrite);
      followCopied(this.alias, src, to);
      const srcDir = parentPath(src);
      await Promise.all([...new Set([srcDir, dstDir])].map((d) => this.list(d)));
      this.reveal(dstDir);
      // A moved folder keeps its expanded state under its new path.
      for (const p of [...this.expanded]) {
        if (p === src || p.startsWith(src + "/")) {
          this.expanded.delete(p);
          this.expanded.add(to + p.slice(src.length));
        }
      }
      this.select(to);
      toast.success(`Moved ${name}`, { description: to });
    } catch (e) {
      toast.error(`Could not move ${name}`, { description: errMsg(e) });
    }
  }

  /** Remembers node for a later paste, here or in another host's explorer. */
  copy(node: TreeNode): void {
    clipboard.item = { alias: this.alias, path: node.path, name: node.name };
    toast.success(`Copied ${node.name}`, { description: "Paste it into a folder, on this host or another." });
  }

  /**
   * Copies the clipboard item into dir. Pasting next to the original makes a numbered copy;
   * any other clash asks first. Between hosts, hui relays the content.
   */
  async paste(dir: string): Promise<void> {
    const item = clipboard.item;
    if (!item) return;
    // Pasting onto the copied folder itself (Ctrl+C, Ctrl+V on one row) duplicates it beside itself.
    if (item.alias === this.alias && dir === item.path) dir = parentPath(item.path);
    await this.copyIn(item, dir);
  }

  /** Whether item may be copied into dir: anywhere but into itself on its own host. */
  canCopy(item: CopiedItem, dir: string): boolean {
    if (!dir) return false;
    return item.alias !== this.alias || (dir !== item.path && !dir.startsWith(item.path + "/"));
  }

  /** Copies item (from this host or another) into dir: a paste or a drop. */
  async copyIn(item: CopiedItem, dir: string): Promise<void> {
    try {
      const sameFolder = item.alias === this.alias && parentPath(item.path) === dir;
      let overwrite = false;
      if (!sameFolder && ((await SessionService.Existing(this.alias, dir, [item.name])) ?? []).length > 0) {
        const choice = await this.askConflict("copy", dir, [item.name]);
        if (choice === "cancel") return;
        overwrite = choice === "overwrite";
      }
      let to = "";
      try {
        to = await SessionService.Copy(item.alias, item.path, this.alias, dir, overwrite);
      } finally {
        await this.list(dir);
        this.reveal(dir);
      }
      this.select(to);
      toast.success(`Pasted ${item.name}`, { description: to });
    } catch (e) {
      transferError(e);
    }
  }

  /** Whether src may be moved into dstDir: not into itself, its own parent, or its descendants. */
  canMove(src: string, dstDir: string): boolean {
    if (!src || !dstDir) return false;
    if (dstDir === src || dstDir.startsWith(src + "/")) return false;
    return parentPath(src) !== dstDir;
  }

  /** Asks the user about names that already exist in dir; resolves with their answer. */
  askConflict(mode: ConflictAsk["mode"], dir: string, names: string[]): Promise<ConflictChoice> {
    return new Promise((resolve) => {
      this.conflict = {
        mode,
        dir,
        names,
        resolve: (choice) => {
          this.conflict = null;
          resolve(choice);
        },
      };
    });
  }

  /** Shows dir expanded (the root is always shown). */
  private reveal(dir: string): void {
    if (dir !== this.root) this.expanded.add(dir);
  }

  copyPath(path: string): void {
    void navigator.clipboard.writeText(path).then(() => toast.success("Path copied"));
  }
}
