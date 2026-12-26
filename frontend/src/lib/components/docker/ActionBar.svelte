<script lang="ts">
  // What can be done to a project or a container, as one strip of words.
  import { Button } from "$lib/components/ui/button";

  let { actions, disabled = false }: {
    actions: { label: string; title?: string; run: () => void }[];
    disabled?: boolean;
  } = $props();
</script>

<div class="flex shrink-0 items-center rounded-full bg-foreground/5 p-0.5">
  {#each actions as a (a.label)}
    <!-- Glass gives every button a lit edge, which shows as a loose line on one without a fill. -->
    <Button size="sm" variant="ghost" class="rounded-full px-3 text-[13px] text-ink-2 shadow-none!" title={a.title} {disabled} onclick={a.run}>{a.label}</Button>
  {/each}
</div>
