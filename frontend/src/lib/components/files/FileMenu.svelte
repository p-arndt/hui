<script lang="ts">
  // The tree's context menu: for a file, a folder, or the empty space below the rows.
  // Anchored to an invisible trigger at the pointer. The tab sits in a glass card whose
  // backdrop-filter makes it the containing block of fixed elements, so x/y are relative to
  // the file browser, not the viewport.
  import Archive from "@lucide/svelte/icons/archive";
  import ClipboardPaste from "@lucide/svelte/icons/clipboard-paste";
  import Code from "@lucide/svelte/icons/code";
  import Copy from "@lucide/svelte/icons/copy";
  import Download from "@lucide/svelte/icons/download";
  import Link from "@lucide/svelte/icons/link";
  import FilePlus from "@lucide/svelte/icons/file-plus";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import FolderPlus from "@lucide/svelte/icons/folder-plus";
  import FolderUp from "@lucide/svelte/icons/folder-up";
  import Pencil from "@lucide/svelte/icons/pencil";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import ScrollText from "@lucide/svelte/icons/scroll-text";
  import SquarePen from "@lucide/svelte/icons/square-pen";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import Trash from "@lucide/svelte/icons/trash";
  import Upload from "@lucide/svelte/icons/upload";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
  import { settings } from "$lib/state/settings.svelte";
  import { ws } from "$lib/state/workspace.svelte";
  import { clipboard, type Explorer } from "./explorer.svelte";
  import type { TreeNode } from "./format";
  import type { Icon } from "./icons";

  let {
    explorer,
    alias,
    open = $bindable(false),
    x,
    y,
    node,
    onfollow,
  }: {
    explorer: Explorer;
    alias: string;
    open?: boolean;
    x: number;
    y: number;
    /** The row right-clicked, or null for the empty space. */
    node: TreeNode | null;
    /** Follows a file live in the preview. */
    onfollow: (node: TreeNode) => void;
  } = $props();
</script>

{#snippet item(label: string, Icon: Icon, run: () => unknown, shortcut?: string, destructive = false)}
  <DropdownMenu.Item variant={destructive ? "destructive" : "default"} onSelect={() => void run()}>
    <Icon />
    {label}
    {#if shortcut}<DropdownMenu.Shortcut>{shortcut}</DropdownMenu.Shortcut>{/if}
  </DropdownMenu.Item>
{/snippet}

{#snippet paste(dir: string)}
  {#if clipboard.item}
    {@const from = clipboard.item.alias === alias ? "" : ` from ${clipboard.item.alias}`}
    {@render item(`Paste ${clipboard.item.name}${from}`, ClipboardPaste, () => explorer.paste(dir), "Ctrl+V")}
  {/if}
{/snippet}

<DropdownMenu.Root bind:open>
  <DropdownMenu.Trigger
    class="pointer-events-none absolute size-px opacity-0"
    style="left: {x}px; top: {y}px"
    tabindex={-1}
    aria-hidden="true"
  />
  <DropdownMenu.Content class="w-56" align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
    {#if node}
      {@const dir = explorer.targetDir(node)}
      {#if node.isDir}
        {@render item("Open shell here", SquareTerminal, () => ws.openShell(alias, node.path))}
        {@render item("Open in VS Code", Code, () => ws.openInVSCode(alias, node.path))}
        {@render item("Open as root", FolderOpen, () => explorer.openRoot(node.path))}
        {@render item("Download…", Download, () => explorer.download(node))}
      {:else}
        {@render item(`Edit in ${settings.editor}`, SquarePen, () => ws.openEditor(alias, node.path), "Enter")}
        {@render item("Follow", ScrollText, () => onfollow(node))}
        {@render item("Download…", Download, () => explorer.download(node))}
      {/if}
      {@render item("Download as archive…", Archive, () => explorer.downloadArchive(node))}
      <DropdownMenu.Separator />
      {@render item("New file", FilePlus, () => explorer.startCreate(dir, "file"))}
      {@render item("New folder", FolderPlus, () => explorer.startCreate(dir))}
      {@render item("Upload files…", Upload, () => explorer.pickUpload(dir, false))}
      {@render item("Upload folder…", FolderUp, () => explorer.pickUpload(dir, true))}
      <DropdownMenu.Separator />
      {@render item("Copy", Copy, () => explorer.copy(node), "Ctrl+C")}
      {@render paste(dir)}
      {@render item("Copy path", Link, () => explorer.copyPath(node.path))}
      {@render item("Rename", Pencil, () => explorer.startRename(node), "F2")}
      {@render item("Delete", Trash, () => (explorer.toDelete = node), "Del", true)}
    {:else}
      {@render item("New file", FilePlus, () => explorer.startCreate(explorer.root, "file"))}
      {@render item("New folder", FolderPlus, () => explorer.startCreate(explorer.root))}
      {@render item("Upload files…", Upload, () => explorer.pickUpload(explorer.root, false))}
      {@render item("Upload folder…", FolderUp, () => explorer.pickUpload(explorer.root, true))}
      {@render paste(explorer.root)}
      {@render item("Open shell here", SquareTerminal, () => ws.openShell(alias, explorer.root))}
      {@render item("Open in VS Code", Code, () => ws.openInVSCode(alias, explorer.root))}
      {@render item("Refresh", RefreshCw, () => explorer.refresh())}
    {/if}
  </DropdownMenu.Content>
</DropdownMenu.Root>
