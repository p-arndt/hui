<script lang="ts">
  // The explorer tree, VS Code style: chevrons, indent guides, inline rename and new folder,
  // and the keyboard (arrows, Home/End, Enter, F2, Del, plus vim motions when enabled).
  import { tick } from "svelte";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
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

  const ROW_HEIGHT = 22;
  const INDENT = 12;
  /** Left padding of a row at this depth. */
  const indent = (depth: number) => `${8 + depth * INDENT}px`;
  const MOTION_KEY = { down: "ArrowDown", up: "ArrowUp", first: "Home", last: "End", in: "ArrowRight", out: "ArrowLeft" } as const;

  let treeEl = $state<HTMLDivElement | null>(null);
  let focused = $state(false);
  const vim = { g: false };

  export function focus(): void {
    treeEl?.focus();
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

{#snippet newFolderRow(depth: number)}
  <div class="relative flex h-[22px] items-center pr-2" style:padding-left={indent(depth)}>
    <span class="size-4 shrink-0"></span>
    <Folder class="mr-1.5 ml-0.5 size-4 shrink-0 text-signal-text" strokeWidth={1.75} />
    {@render nameInput("New folder name", "Folder name")}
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
  <!-- Rows take no focus; the tree handles the keys. -->
  <div
    role="treeitem"
    aria-selected={selected}
    aria-expanded={node.isDir ? isOpen : undefined}
    aria-level={node.depth + 1}
    tabindex="-1"
    data-path={node.path}
    class={["row group/row relative flex h-[22px] cursor-pointer items-center pr-2 text-[13px] select-none", { selected }]}
    style:padding-left={indent(node.depth)}
    onclick={() => {
      explorer.select(node.path);
      focus();
      if (node.isDir) void explorer.toggle(node.path);
    }}
    ondblclick={() => !node.isDir && open(node)}
    oncontextmenu={(e) => onmenu(node, e)}
    onkeydown={() => {}}
  >
    {#each { length: node.depth } as _, d (d)}
      <span class="guide" style:left="calc({indent(d)} + 7px)"></span>
    {/each}
    <span class="flex size-4 shrink-0 items-center justify-center">
      {#if node.isDir}
        <ChevronRight class={["size-3.5 text-muted-foreground transition-transform duration-(--dur-micro)", isOpen && "rotate-90"]} />
      {/if}
    </span>
    <Icon
      class={["mr-1.5 ml-0.5 size-4 shrink-0", node.isDir ? "text-signal-text" : "text-muted-foreground"]}
      strokeWidth={1.75}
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
      {@render newFolderRow(node.depth + 1)}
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
  class={["explorer relative min-h-0 flex-1 overflow-auto py-1 outline-none", { focused }]}
  {onkeydown}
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
    <div class="m-3 rounded-md bg-bad-soft p-3 text-xs">
      <p class="font-medium text-bad">Can't read this folder</p>
      <p class="measured mt-1 break-words text-ink-2">{explorer.errors.get(explorer.root)}</p>
      <Button size="xs" variant="secondary" class="mt-2" onclick={() => void explorer.openRoot(explorer.root)}>Retry</Button>
    </div>
  {:else}
    {#if explorer.creatingIn === explorer.root}
      {@render newFolderRow(0)}
    {/if}
    {#each explorer.rows as node (node.path)}
      {@render row(node)}
    {:else}
      {#if explorer.creatingIn !== explorer.root}
        <div class="px-4 py-6 text-center text-xs text-muted-foreground">
          <p>This folder is empty.</p>
          <Button size="sm" variant="secondary" class="mt-3" onclick={() => void explorer.upload(explorer.root)}>
            <Upload /> Upload files
          </Button>
        </div>
      {/if}
    {/each}
  {/if}
</div>

<style>
  /* VS Code's tree: hover tint, selection tint, a focus outline on the selected row only while
   * the tree has focus, and indent guides that show while the pointer is over the tree. */
  .row:hover {
    background: var(--color-hover);
  }
  .row.selected {
    background: var(--color-accent-soft);
  }
  .explorer.focused .row.selected {
    outline: 1px solid var(--color-focus);
    outline-offset: -1px;
  }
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
