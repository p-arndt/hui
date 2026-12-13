<script lang="ts">
  // The explorer tree, VS Code style: chevrons, indent guides, inline rename and new folder,
  // and the keyboard (arrows, Home/End, Enter, F2, Del, plus vim motions when enabled).
  import { tick } from "svelte";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import FilePlus from "@lucide/svelte/icons/file-plus";
  import Folder from "@lucide/svelte/icons/folder";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Upload from "@lucide/svelte/icons/upload";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Skeleton } from "$lib/components/ui/skeleton";
  import { focusSidebar, vimMotion } from "$lib/keys.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import { ws } from "$lib/state/workspace.svelte";
  import type { Explorer } from "./explorer.svelte";
  import { humanSize, parentPath, type TreeNode } from "./format";
  import { fileIcon } from "./icons";

  let {
    explorer,
    alias,
    onmenu,
  }: {
    explorer: Explorer;
    alias: string;
    /** Right-click on a row, or on the empty space (node = null). */
    onmenu: (node: TreeNode | null, ev: MouseEvent) => void;
  } = $props();

  const ROW_HEIGHT = 24;
  const INDENT = 12;
  /** Left padding of a row at this depth. */
  const indent = (depth: number) => `${8 + depth * INDENT}px`;
  const MOTION_KEY = { down: "ArrowDown", up: "ArrowUp", first: "Home", last: "End", in: "ArrowRight", out: "ArrowLeft" } as const;

  let treeEl = $state<HTMLDivElement | null>(null);
  let focused = $state(false);
  const vim = { g: false };

  /** Custom type of an in-tree drag. OS file drags don't carry it, so Wails keeps those. */
  const DRAG_MIME = "application/x-hui-path";
  /** The path being dragged inside this tree, or null. */
  let dragPath: string | null = null;
  /** The folder under an in-tree drag that would take it: a folder row, or the root. */
  let dropHover = $state<string | null>(null);

  export function focus(): void {
    treeEl?.focus();
  }

  /** The folder an in-tree drag would drop into right now, or null (not ours, or not allowed). */
  function dropDir(ev: DragEvent): string | null {
    if (!dragPath || !ev.dataTransfer?.types.includes(DRAG_MIME)) return null;
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-path]");
    const dir = el ? (el.dataset.path ?? null) : explorer.root;
    if (el && !explorer.rows.find((r) => r.path === dir)?.isDir) return null;
    return dir && explorer.canMove(dragPath, dir) ? dir : null;
  }

  function ondragover(ev: DragEvent): void {
    const dir = dropDir(ev);
    dropHover = dir;
    if (dir === null || !ev.dataTransfer) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "move";
  }

  function ondrop(ev: DragEvent): void {
    const dir = dropDir(ev);
    dropHover = null;
    if (dir === null || !dragPath) return;
    ev.preventDefault();
    void explorer.moveInto(dragPath, dir);
  }

  function ondragstart(ev: DragEvent, node: TreeNode): void {
    if (!ev.dataTransfer) return;
    dragPath = node.path;
    ev.dataTransfer.effectAllowed = "move";
    ev.dataTransfer.setData(DRAG_MIME, node.path);
  }

  function ondragend(): void {
    dragPath = null;
    dropHover = null;
  }

  async function select(path: string): Promise<void> {
    explorer.select(path);
    await tick();
    treeEl?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)?.scrollIntoView({ block: "nearest" });
  }

  /** Enter or double-click: folders fold, files open in the remote editor. */
  function open(node: TreeNode): void {
    if (node.isDir) void explorer.toggle(node.path);
    else void ws.openEditor(alias, node.path);
  }

  function onkeydown(ev: KeyboardEvent): void {
    if (explorer.editing) return;
    const rows = explorer.rows;
    if (settings.vimKeys) {
      const m = vimMotion(ev, vim);
      if (m === "halfDown" || m === "halfUp") {
        ev.preventDefault();
        const page = Math.max(1, Math.floor((treeEl?.clientHeight ?? 300) / ROW_HEIGHT / 2));
        const i = rows.findIndex((r) => r.path === explorer.selected);
        const next = rows[Math.max(0, Math.min(rows.length - 1, i + (m === "halfDown" ? page : -page)))];
        if (next) void select(next.path);
        return;
      }
      if (m) return onkeydown(new KeyboardEvent("keydown", { key: MOTION_KEY[m] }));
      if (ev.key === "g") return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      focusSidebar();
      return;
    }
    const i = rows.findIndex((r) => r.path === explorer.selected);
    const node = rows[i];
    let handled = true;
    switch (ev.key) {
      case "ArrowDown":
        if (rows.length) void select(rows[Math.min(i + 1, rows.length - 1)].path);
        break;
      case "ArrowUp":
        if (rows.length) void select(rows[Math.max(i - 1, 0)].path);
        break;
      case "Home":
        if (rows.length) void select(rows[0].path);
        break;
      case "End":
        if (rows.length) void select(rows[rows.length - 1].path);
        break;
      case "ArrowRight":
        if (node?.isDir) {
          if (!explorer.expanded.has(node.path)) void explorer.toggle(node.path, true);
          else if (rows[i + 1]?.depth === node.depth + 1) void select(rows[i + 1].path);
        }
        break;
      case "ArrowLeft":
        if (node?.isDir && explorer.expanded.has(node.path)) void explorer.toggle(node.path, false);
        else if (node) {
          const parent = parentPath(node.path);
          if (rows.some((r) => r.path === parent)) void select(parent);
        }
        break;
      case "Enter":
        if (node) open(node);
        break;
      case "F2":
        if (node) explorer.startRename(node);
        break;
      case "Delete":
        if (node) explorer.toDelete = node;
        break;
      default:
        handled = false;
    }
    if (handled) ev.preventDefault();
  }

  /** Attachment for the inline name field: focus, and select the name without its extension. */
  function focusName(el: HTMLInputElement) {
    el.focus();
    const dot = el.value.lastIndexOf(".");
    el.setSelectionRange(0, dot > 0 ? dot : el.value.length);
  }

  function cancelEdit(): void {
    explorer.cancelEdit();
    focus();
  }

  async function commitEdit(): Promise<void> {
    if (await explorer.commitEdit()) cancelEdit();
  }
</script>

<!-- Inline field for a new folder's name or a rename: Enter commits, Esc or leaving cancels. -->
{#snippet nameInput(label: string, placeholder?: string)}
  <Input
    aria-label={label}
    {placeholder}
    class="h-[18px] min-w-0 flex-1 rounded-sm px-1 py-0 text-[13px] md:text-[13px]"
    bind:value={explorer.editValue}
    {@attach focusName}
    onclick={(e) => e.stopPropagation()}
    onkeydown={(e) => {
      e.stopPropagation();
      if (e.key === "Enter") void commitEdit();
      if (e.key === "Escape") cancelEdit();
    }}
    onblur={cancelEdit}
  />
{/snippet}

{#snippet newRow(depth: number)}
  {@const isFile = explorer.creatingKind === "file"}
  <div class="relative mx-1 flex h-6 items-center pr-2" style:padding-left={indent(depth)}>
    <span class="size-3.5 shrink-0"></span>
    {#if isFile}
      <FilePlus class="mr-1.5 ml-0.5 size-3.5 shrink-0 text-muted-foreground" />
      {@render nameInput("New file name", "File name")}
    {:else}
      <Folder class="mr-1.5 ml-0.5 size-3.5 shrink-0 text-signal-text" />
      {@render nameInput("New folder name", "Folder name")}
    {/if}
  </div>
{/snippet}

<!-- A line under an open folder: its error, or that it is empty. -->
{#snippet note(depth: number, text: string, cls: string)}
  <div class={["truncate py-0.5", cls]} style:padding-left="calc({indent(depth)} + 22px)">{text}</div>
{/snippet}

{#snippet row(node: TreeNode)}
  {@const isOpen = node.isDir && explorer.expanded.has(node.path)}
  {@const Icon = node.isDir ? (isOpen ? FolderOpen : Folder) : fileIcon(node.name)}
  {@const selected = explorer.selected === node.path}
  <!-- Rows take no focus; the tree handles the keys. Dropping OS files on a row uploads into its
       folder (the row's own, or its parent's for a file); dragging a row moves it onto a folder. -->
  <div
    role="treeitem"
    aria-selected={selected}
    aria-expanded={node.isDir ? isOpen : undefined}
    aria-level={node.depth + 1}
    tabindex="-1"
    data-path={node.path}
    data-file-drop-target=""
    data-drop-alias={alias}
    data-drop-dir={node.isDir ? node.path : parentPath(node.path)}
    draggable={!explorer.editing}
    class={[
      "row group/row relative mx-1 flex h-6 cursor-pointer items-center rounded-md pr-2 text-[13px] select-none",
      selected ? "bg-foreground/[0.08] text-foreground hover:bg-foreground/[0.08]" : "hover:bg-hover",
      // The keyboard cursor, shown only while the tree itself has focus.
      selected && focused && "ring-1 ring-signal/40 ring-inset",
      { selected, dropping: dropHover === node.path },
    ]}
    style:padding-left={indent(node.depth)}
    onclick={() => {
      explorer.select(node.path);
      focus();
      if (node.isDir) void explorer.toggle(node.path);
    }}
    ondblclick={() => !node.isDir && open(node)}
    oncontextmenu={(e) => onmenu(node, e)}
    ondragstart={(e) => ondragstart(e, node)}
    ondragend={ondragend}
    onkeydown={() => {}}
  >
    {#each { length: node.depth } as _, d (d)}
      <span class="guide" style:left="calc({indent(d)} + 3px)"></span>
    {/each}
    {#if selected}
      <span class="absolute inset-y-1 left-0 w-0.5 rounded-full bg-signal" aria-hidden="true"></span>
    {/if}
    <span class="flex size-3.5 shrink-0 items-center justify-center">
      {#if node.isDir}
        <ChevronRight class={["size-3.5 text-muted-foreground transition-transform duration-(--dur-micro)", isOpen && "rotate-90"]} />
      {/if}
    </span>
    <Icon
      class={["mr-1.5 ml-0.5 size-3.5 shrink-0", node.isDir ? "text-signal-text" : "text-muted-foreground"]}
    />
    {#if explorer.renaming === node.path}
      {@render nameInput("New name")}
    {:else}
      <span class={["truncate", node.name.startsWith(".") && "text-muted-foreground"]}>{node.name}</span>
      {#if explorer.loading.has(node.path)}
        <RefreshCw class="ml-1.5 size-3 shrink-0 animate-spin text-muted-foreground" />
      {/if}
      {#if !node.isDir}
        <span class="measured ml-auto hidden pl-3 text-[11px] text-muted-foreground group-hover/row:inline">
          {humanSize(node.entry.size)}
        </span>
      {/if}
    {/if}
  </div>
  {#if isOpen}
    {#if explorer.creatingIn === node.path}
      {@render newRow(node.depth + 1)}
    {/if}
    {#if explorer.errors.has(node.path)}
      {@render note(node.depth + 1, explorer.errors.get(node.path) ?? "", "measured text-[11px] text-bad")}
    {:else if explorer.visible(node.path)?.length === 0}
      {@render note(node.depth + 1, "empty", "text-[12px] text-muted-foreground italic")}
    {/if}
  {/if}
{/snippet}

<div
  bind:this={treeEl}
  role="tree"
  tabindex="0"
  aria-label="Files on {alias}"
  class={["explorer relative min-h-0 flex-1 overflow-auto py-1 outline-none", { focused, dropping: dropHover === explorer.root }]}
  data-file-drop-target=""
  data-drop-alias={alias}
  data-drop-dir={explorer.root}
  {onkeydown}
  {ondragover}
  {ondrop}
  ondragleave={(e) => {
    if (!treeEl?.contains(e.relatedTarget as Node | null)) dropHover = null;
  }}
  onfocusin={() => {
    focused = true;
    if (!explorer.selected && explorer.rows.length) explorer.select(explorer.rows[0].path);
  }}
  onfocusout={(e) => {
    if (!treeEl?.contains(e.relatedTarget as Node | null)) focused = false;
  }}
  oncontextmenu={(e) => {
    if (!(e.target as HTMLElement).closest("[data-path]")) onmenu(null, e);
  }}
>
  {#if !explorer.root || (explorer.loading.has(explorer.root) && !explorer.children.has(explorer.root))}
    <div class="space-y-1 px-3 pt-1" aria-hidden="true">
      {#each [70, 55, 80, 45, 62, 50] as w, i (i)}
        <Skeleton class="h-3.5" style="width: {w}%" />
      {/each}
    </div>
  {:else if explorer.errors.has(explorer.root) && !explorer.children.has(explorer.root)}
    <div class="m-3 rounded-xl bg-bad/[0.08] p-3 text-xs">
      <p class="font-medium text-bad">Can't read this folder</p>
      <p class="measured mt-1 break-words text-ink-2">{explorer.errors.get(explorer.root)}</p>
      <Button size="xs" variant="secondary" class="mt-2" onclick={() => void explorer.openRoot(explorer.root)}>Retry</Button>
    </div>
  {:else}
    {#if explorer.creatingIn === explorer.root}
      {@render newRow(0)}
    {/if}
    {#each explorer.rows as node (node.path)}
      {@render row(node)}
    {:else}
      {#if explorer.creatingIn !== explorer.root}
        <div class="px-4 py-6 text-center text-xs text-muted-foreground">
          <p>This folder is empty.</p>
          <Button size="sm" variant="secondary" class="mt-3" onclick={() => void explorer.pickUpload(explorer.root, false)}>
            <Upload /> Upload files
          </Button>
        </div>
      {/if}
    {/each}
  {/if}
</div>

<style>
  /* A drop target under the pointer: an OS file drag (Wails sets the class) or an in-tree move. */
  .row.dropping,
  .row.file-drop-target-active,
  .explorer.dropping,
  .explorer.file-drop-target-active {
    background: var(--color-accent-soft);
    outline: 1px dashed var(--color-focus);
    outline-offset: -1px;
  }
  /* Indent guides show while the pointer is over the tree or the tree has focus. */
  .guide {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--color-rule-2);
    opacity: 0;
    transition: opacity var(--dur-short);
  }
  .explorer:hover .guide,
  .explorer.focused .guide {
    opacity: 0.7;
  }
</style>
