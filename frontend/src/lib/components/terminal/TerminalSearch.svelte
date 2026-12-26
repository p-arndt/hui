<script lang="ts">
  // The search bar over a terminal. It sits outside xterm's element, so nothing typed here
  // reaches the shell and its Esc is not the first half of a double Esc.
  import CaseSensitiveIcon from "@lucide/svelte/icons/case-sensitive";
  import RegexIcon from "@lucide/svelte/icons/regex";
  import ChevronUpIcon from "@lucide/svelte/icons/chevron-up";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import XIcon from "@lucide/svelte/icons/x";
  import { fly } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";
  import { Input } from "$lib/components/ui/input";
  import IconButton from "$lib/components/common/IconButton.svelte";
  import type { PaneSearch } from "./pane-search.svelte";
  import { countLabel } from "./search";

  let { search, ref = $bindable() }: { search: PaneSearch; ref?: HTMLElement } = $props();

  let input = $state<HTMLInputElement | null>(null);

  $effect(() => {
    void search.summons;
    input?.focus();
    input?.select();
  });

  function onkeydown(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      search.close();
    } else if (e.key === "Enter" && e.target === input) {
      e.preventDefault();
      if (e.shiftKey) search.previous();
      else search.next();
    }
  }

  // A press on a button would take the keyboard out of the field (in WebKit to nowhere, where
  // the next letters go to the host list).
  function keepFocus(e: MouseEvent) {
    if (e.target !== input) e.preventDefault();
  }

  const status = $derived.by(() => {
    // Fading out after a close, the results are already gone.
    if (!search.open || !search.query) return "";
    return search.error ? "Invalid regex" : countLabel(search.index, search.count);
  });
  const stuck = $derived(search.count === 0);
  const toggle = (on: boolean) => (on ? "bg-foreground/10 text-foreground" : "text-muted-foreground");
</script>

<!-- Only listens to what its own controls let through. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  bind:this={ref}
  class="absolute top-2 right-4 z-10 flex max-w-[calc(100%-2rem)] items-center gap-0.5 rounded-lg bg-(--solid-paper-2) p-1 shadow-(--shadow-float) select-none"
  role="search"
  aria-label="Find in terminal"
  data-terminal-search=""
  {onkeydown}
  onmousedown={keepFocus}
  transition:fly={{ y: prefersReducedMotion.current ? 0 : -6, duration: 120 }}
>
  <Input
    bind:ref={input}
    bind:value={search.query}
    oninput={() => search.search()}
    class="measured h-7 w-48 min-w-16 shrink"
    placeholder="Find"
    aria-label="Find"
    aria-invalid={!!search.error}
    title={search.error || undefined}
    autocomplete="off"
    autocapitalize="off"
    spellcheck={false}
  />
  <span
    class={[
      "min-w-22 shrink-0 px-1.5 text-center text-xs whitespace-nowrap tabular-nums",
      search.error ? "text-bad" : "text-muted-foreground",
    ]}
    role="status"
    title={search.error || undefined}
  >
    {status}
  </span>
  <IconButton
    label="Match case"
    aria-pressed={search.caseSensitive}
    class={toggle(search.caseSensitive)}
    onclick={() => {
      search.caseSensitive = !search.caseSensitive;
      search.search();
    }}
  >
    <CaseSensitiveIcon class="size-4" />
  </IconButton>
  <IconButton
    label="Regular expression"
    aria-pressed={search.regex}
    class={toggle(search.regex)}
    onclick={() => {
      search.regex = !search.regex;
      search.search();
    }}
  >
    <RegexIcon class="size-3.5" />
  </IconButton>
  <IconButton label="Previous match" shortcut="Shift+Enter" disabled={stuck} onclick={() => search.previous()}>
    <ChevronUpIcon class="size-4" />
  </IconButton>
  <IconButton label="Next match" shortcut="Enter" disabled={stuck} onclick={() => search.next()}>
    <ChevronDownIcon class="size-4" />
  </IconButton>
  <IconButton label="Close" shortcut="Esc" onclick={() => search.close()}>
    <XIcon class="size-4" />
  </IconButton>
</div>
