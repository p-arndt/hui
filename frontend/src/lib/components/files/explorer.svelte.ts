// The state of one host's file explorer: a lazily listed tree, the selection, inline edits and
// the file operations. No DOM in here; the components render it and call its methods.
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { toast } from "svelte-sonner";
import { SessionService } from "$bindings/hui/services";
import type { FileEntry } from "$bindings/hui/services/models";
import { errMsg } from "$lib/state/workspace.svelte";
import { joinPath, parentPath, type TreeNode } from "./format";

/** What a new inline name creates. */
export type CreateKind = "file" | "folder";
/** The answer to a name clash: replace, leave the clashing items out, or stop. */
export type ConflictChoice = "overwrite" | "skip" | "cancel";
/** A clash waiting for the user: names already present in dir, for an upload or a move. */
export interface ConflictAsk {
  mode: "upload" | "move";
  dir: string;
  names: string[];
  resolve: (choice: ConflictChoice) => void;
}

/** The last path segment of a local path, split on both / and \. */
const localName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
/** The last path segment of a POSIX remote path. */
const remoteName = (p: string) => p.slice(p.lastIndexOf("/") + 1);
/** Toasts a failed transfer, except one the user cancelled (the status bar already says so). */
const transferError = (e: unknown) => {
  const msg = errMsg(e);
  if (!/cancelled/i.test(msg)) toast.error("Transfer failed", { description: msg });
};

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
      return resolved;
    } catch (e) {
      this.errors.set(dir, errMsg(e));
      return null;
    } finally {
      this.loading.delete(dir);
    }
  }

  /** Re-roots the explorer at dir ("" = home). */
  async openRoot(dir: string): Promise<void> {
    const resolved = await this.list(dir);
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
    if (!this.children.has(path)) await this.list(path);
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
