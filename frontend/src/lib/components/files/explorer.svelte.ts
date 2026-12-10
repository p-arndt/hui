// The state of one host's file explorer: a lazily listed tree, the selection, inline edits and
// the file operations. No DOM in here; the components render it and call its methods.
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { toast } from "svelte-sonner";
import { SessionService } from "$bindings/hui/services";
import type { FileEntry } from "$bindings/hui/services/models";
import { errMsg } from "$lib/state/workspace.svelte";
import { joinPath, parentPath, type TreeNode } from "./format";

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

  /** Inline edits: rename of an existing path, or a new folder inside a directory. */
  renaming = $state<string | null>(null);
  creatingIn = $state<string | null>(null);
  editValue = $state("");

  /** Waiting for the delete confirmation. */
  toDelete = $state<TreeNode | null>(null);
  deleting = $state(false);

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

  async startCreate(dir: string): Promise<void> {
    this.renaming = null;
    if (dir !== this.root) await this.toggle(dir, true);
    this.creatingIn = dir;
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
        await SessionService.Mkdir(this.alias, path);
        await this.list(this.creatingIn);
        this.select(path);
      }
      return true;
    } catch (e) {
      toast.error(errMsg(e));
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
      toast.error(errMsg(e));
    } finally {
      this.deleting = false;
    }
  }

  async download(node: TreeNode): Promise<void> {
    try {
      const saved = await SessionService.Download(this.alias, node.path);
      if (saved) toast.success(`Saved ${node.name}`, { description: saved });
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  async upload(dir = this.targetDir()): Promise<void> {
    try {
      const n = await SessionService.Upload(this.alias, dir);
      if (n > 0) {
        toast.success(`Uploaded ${n} file${n === 1 ? "" : "s"}`);
        await this.list(dir);
        if (dir !== this.root) await this.toggle(dir, true);
      }
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  copyPath(path: string): void {
    void navigator.clipboard.writeText(path).then(() => toast.success("Path copied"));
  }
}
