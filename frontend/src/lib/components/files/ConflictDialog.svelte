<script lang="ts">
  // Asked when an upload, a move or a paste would land on names that already exist in the target
  // folder. Overwrite replaces them (for an upload, folders are merged), Skip leaves them out,
  // Keep both (a paste) gives the copy a free name, Cancel stops.
  import * as Dialog from "$lib/components/ui/dialog";
  import { Button } from "$lib/components/ui/button";
  import type { ConflictAsk, ConflictChoice } from "./explorer.svelte";

  let {
    conflict,
    onchoose,
  }: {
    conflict: ConflictAsk | null;
    onchoose: (choice: ConflictChoice) => void;
  } = $props();

  const LIST_LIMIT = 6;
  const shown = $derived(conflict?.names.slice(0, LIST_LIMIT) ?? []);
  const more = $derived((conflict?.names.length ?? 0) - shown.length);
</script>

<Dialog.Root open={conflict !== null} onOpenChange={(o) => !o && onchoose("cancel")}>
  <Dialog.Content class="sm:max-w-[460px]">
    <Dialog.Header>
      <Dialog.Title>
        {conflict?.names.length === 1 ? "This name is taken" : "These names are taken"}
      </Dialog.Title>
      <Dialog.Description>
        {#if conflict?.mode === "move"}
          Moving into {conflict.dir} would replace the item already there. Overwrite replaces it.
        {:else if conflict?.mode === "copy"}
          {conflict.dir} already has this. Overwrite replaces it; Keep both gives the copy a numbered name.
        {:else}
          {conflict?.dir} already has these. Overwrite replaces them; folders are merged, not replaced.
        {/if}
      </Dialog.Description>
    </Dialog.Header>
    <div class="measured max-h-40 overflow-auto rounded-xl bg-foreground/[0.035] px-3 py-2 text-xs break-all">
      {#each shown as name (name)}
        <div class="truncate">{name}</div>
      {/each}
      {#if more > 0}
        <div class="text-muted-foreground">and {more} more</div>
      {/if}
    </div>
    <Dialog.Footer>
      <Button size="sm" variant="ghost" onclick={() => onchoose("cancel")}>Cancel</Button>
      {#if conflict?.mode === "copy"}
        <Button size="sm" variant="secondary" onclick={() => onchoose("keep")}>Keep both</Button>
      {:else}
        <Button size="sm" variant="secondary" onclick={() => onchoose("skip")}>Skip existing</Button>
      {/if}
      <Button size="sm" variant="destructive" onclick={() => onchoose("overwrite")}>Overwrite</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
