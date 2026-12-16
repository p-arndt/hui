<script lang="ts">
  // The explorer's title row (actions show on hover, like VS Code's view title) and the root
  // row: the folder name, click to type another path, up to the parent.
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Code from "@lucide/svelte/icons/code";
  import Eye from "@lucide/svelte/icons/eye";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import FilePlus from "@lucide/svelte/icons/file-plus";
  import FolderPlus from "@lucide/svelte/icons/folder-plus";
  import ListCollapse from "@lucide/svelte/icons/list-collapse";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Upload from "@lucide/svelte/icons/upload";
  import { Input } from "$lib/components/ui/input";
  import IconButton from "$lib/components/common/IconButton.svelte";
  import { ws } from "$lib/state/workspace.svelte";
  import type { Explorer } from "./explorer.svelte";

  let { explorer, alias }: { explorer: Explorer; alias: string } = $props();

  let editingRoot = $state(false);
  let rootInput = $state("");

  function commitRoot(): void {
    editingRoot = false;
    const p = rootInput.trim();
    if (p && p !== explorer.root) void explorer.openRoot(p);
  }
</script>

<div class="group/title flex h-9 shrink-0 items-center gap-1 pr-1.5 pl-3">
  <span class="section-label">Explorer</span>
  <div
    class="ml-auto flex items-center opacity-60 transition-opacity duration-(--dur-micro) group-hover/title:opacity-100 focus-within:opacity-100"
  >
    <IconButton label="New file" size="icon-xs" onclick={() => void explorer.startCreate(explorer.targetDir(), "file")}>
      <FilePlus class="size-3.5" />
    </IconButton>
    <IconButton label="New folder" size="icon-xs" onclick={() => void explorer.startCreate(explorer.targetDir())}>
      <FolderPlus class="size-3.5" />
    </IconButton>
    <IconButton label="Upload files" size="icon-xs" onclick={() => void explorer.pickUpload(explorer.targetDir(), false)}>
      <Upload class="size-3.5" />
    </IconButton>
    <IconButton label="Open in VS Code" size="icon-xs" onclick={() => void ws.openInVSCode(alias, explorer.root)}>
      <Code class="size-3.5" />
    </IconButton>
    <IconButton label="Refresh" size="icon-xs" onclick={() => void explorer.refresh()}>
      <RefreshCw class="size-3.5" />
    </IconButton>
    <IconButton
      label={explorer.showHidden ? "Hide dotfiles" : "Show dotfiles"}
      size="icon-xs"
      onclick={() => (explorer.showHidden = !explorer.showHidden)}
    >
      {#if explorer.showHidden}<EyeOff class="size-3.5" />{:else}<Eye class="size-3.5" />{/if}
    </IconButton>
    <IconButton label="Collapse folders" size="icon-xs" onclick={() => explorer.collapseAll()}>
      <ListCollapse class="size-3.5" />
    </IconButton>
  </div>
</div>

<div class="mx-2 flex h-7 shrink-0 items-center gap-1 rounded-md bg-foreground/[0.04] pr-1.5 pl-2">
  {#if editingRoot}
    <!-- svelte-ignore a11y_autofocus -->
    <Input
      aria-label="Folder path"
      class="measured h-5 min-w-0 flex-1 rounded-sm px-1.5 text-xs md:text-xs"
      bind:value={rootInput}
      autofocus
      onkeydown={(e) => {
        if (e.key === "Enter") commitRoot();
        if (e.key === "Escape") editingRoot = false;
      }}
      onblur={() => (editingRoot = false)}
    />
  {:else}
    <button
      type="button"
      class="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-xs font-medium tracking-wide uppercase hover:bg-hover"
      title="{explorer.root} — click to go to another folder"
      onclick={() => {
        rootInput = explorer.root;
        editingRoot = true;
      }}
    >
      <span class="truncate">{explorer.rootName || "…"}</span>
      <span class="measured truncate text-[11px] font-normal tracking-normal text-muted-foreground normal-case [direction:rtl]">
        <bdo dir="ltr">{explorer.root}</bdo>
      </span>
    </button>
    <IconButton label="Parent folder" size="icon-xs" class="size-5" disabled={explorer.root === "/"} onclick={() => explorer.goUp()}>
      <ArrowUp class="size-3.5" />
    </IconButton>
  {/if}
</div>
