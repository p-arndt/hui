<script lang="ts">
  // The preview pane while no file is open: the folder at hand, what is in it, what to do next.
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import FolderPlus from "@lucide/svelte/icons/folder-plus";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import Upload from "@lucide/svelte/icons/upload";
  import type { FileEntry } from "$bindings/hui/services/models";
  import { Button } from "$lib/components/ui/button";
  import { Kbd } from "$lib/components/ui/kbd";

  let {
    dir,
    entries,
    onshell,
    onupload,
    onnewfolder,
  }: {
    dir: string;
    /** The folder's visible entries, or null while it is not listed yet. */
    entries: FileEntry[] | null;
    onshell: () => void;
    onupload: () => void;
    onnewfolder: () => void;
  } = $props();

  const folders = $derived(entries?.filter((e) => e.isDir).length ?? 0);
</script>

<div class="grid h-full place-items-center p-8">
  <div class="flex max-w-sm flex-col items-center text-center">
    <FolderOpen class="size-10 text-signal-text/70" strokeWidth={1.25} />
    <p class="measured mt-3 max-w-full truncate text-sm">{dir || "…"}</p>
    <p class="mt-1 text-xs text-muted-foreground">
      {#if entries}
        {folders} folders · {entries.length - folders} files
      {:else}
        Select a file to preview it.
      {/if}
    </p>
    <div class="mt-5 flex flex-wrap justify-center gap-2">
      <Button size="sm" onclick={onshell}><SquareTerminal /> Shell here</Button>
      <Button size="sm" variant="secondary" onclick={onupload}><Upload /> Upload</Button>
      <Button size="sm" variant="secondary" onclick={onnewfolder}><FolderPlus /> New folder</Button>
    </div>
    <p class="mt-6 flex flex-wrap items-center justify-center gap-1 text-[11px] text-muted-foreground">
      <Kbd>↑</Kbd><Kbd>↓</Kbd> move · <Kbd>→</Kbd> open folder · <Kbd>Enter</Kbd> edit · <Kbd>F2</Kbd> rename
    </p>
  </div>
</div>
