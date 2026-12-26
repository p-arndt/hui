<script lang="ts">
  // One setting: what it is on the left, its control on the right (or under the title when
  // stacked). A dot marks a value that differs from the default; the reset button shows on hover
  // or focus, and stays in the tab order while it is there.
  import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
  import type { Snippet } from "svelte";

  let {
    title,
    hint,
    forId,
    stacked = false,
    modified = false,
    onreset,
    control,
    footer,
  }: {
    title: string;
    hint?: string;
    forId?: string;
    stacked?: boolean;
    modified?: boolean;
    /** Given for a setting with a default; the reset button shows while it is modified. */
    onreset?: () => void;
    control: Snippet;
    footer?: Snippet;
  } = $props();

  const resetButton = "grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity duration-(--dur-micro) hover:bg-foreground/7 hover:text-foreground group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100";
</script>

<!-- The rows of a group are told apart by a line between them; the group itself has no box. -->
<div class="group/row relative flex flex-col py-3 before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-foreground/6 first:before:hidden">
  <div class={["flex items-center gap-6", stacked ? "" : "min-h-11"]}>
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-2">
        {#if forId}
          <label for={forId} class="text-[13px] font-medium text-foreground">{title}</label>
        {:else}
          <div class="text-[13px] font-medium text-foreground">{title}</div>
        {/if}
        {#if modified}
          <span class="size-1.5 shrink-0 rounded-full bg-signal" role="img" aria-label="Changed from the default" title="Changed from the default"></span>
        {/if}
      </div>
      {#if hint}<p class="mt-0.5 text-[12px] leading-snug text-muted-foreground">{hint}</p>{/if}
    </div>
    {#if !stacked}
      <div class="flex shrink-0 items-center gap-3">
        <!-- Before the control, so the controls of a page stay in one line whether changed or not. -->
        {#if modified && onreset}
          <button type="button" class={resetButton} aria-label="Reset {title}" title="Reset to default" onclick={onreset}>
            <RotateCcwIcon class="size-3.5" />
          </button>
        {/if}
        {@render control()}
      </div>
    {:else if modified && onreset}
      <button type="button" class={resetButton} aria-label="Reset {title}" title="Reset to default" onclick={onreset}>
        <RotateCcwIcon class="size-3.5" />
      </button>
    {/if}
  </div>
  {#if stacked}
    <div class="mt-3">{@render control()}</div>
  {/if}
  {#if footer}{@render footer()}{/if}
</div>
