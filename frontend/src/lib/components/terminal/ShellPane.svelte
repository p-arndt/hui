<script lang="ts">
  import { untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import type { Tab } from "$lib/state/workspace.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import Connecting from "./Connecting.svelte";
  import { terminalFrame } from "./theme";

  let { tab, active }: { tab: Tab; active: boolean } = $props();

  // Loaded while the host connects, so the shell never waits for it.
  const terminal = import("./Terminal.svelte");

  // Tabs that open without the placeholder (editors, reconnects) have nothing to reveal.
  let revealed = $state(untrack(() => !tab.connecting));
  // A shell that stays quiet (no prompt yet, a slow motd) is still shown after this long.
  const FALLBACK_MS = 1500;

  const reduce = $derived(prefersReducedMotion.current);

  $effect(() => {
    if (tab.connecting || revealed) return;
    const timer = setTimeout(() => (revealed = true), FALLBACK_MS);
    return () => clearTimeout(timer);
  });
</script>

<!-- The terminal's frame before the terminal is there. It carries the same attributes, so app.css
     paints it alike and the surface never changes while a tab opens: only what is on it fades. -->
{#snippet plate()}
  <div
    class="absolute inset-0 bg-(--term-bg)"
    style:--term-bg={terminalFrame(settings.terminalStyle, settings.colorScheme)}
    data-terminal=""
    data-terminal-glass={settings.terminalStyle === "glass" ? "" : undefined}
  ></div>
{/snippet}

<div class="relative h-full w-full overflow-hidden">
  {#if tab.connecting}
    {@render plate()}
  {:else}
    <div class={["shell h-full w-full", !revealed && "concealed"]}>
      {#await terminal}
        {@render plate()}
      {:then { default: Terminal }}
        <Terminal {tab} {active} onready={() => (revealed = true)} />
      {/await}
    </div>
  {/if}

  {#if !revealed}
    <div class={["absolute inset-0 z-10", settings.terminalStyle === "dark" && "dark"]} out:fade={{ duration: reduce ? 0 : 220, easing: cubicOut }}>
      <Connecting {tab} />
    </div>
  {/if}
</div>

<style>
  .shell :global([data-terminal] > *) {
    transition: opacity var(--dur-short) var(--ease-out);
  }
  /* !important: a background image sets its own opacity inline. */
  .concealed :global([data-terminal] > *) {
    opacity: 0 !important;
  }

  @media (prefers-reduced-motion: reduce) {
    .shell :global([data-terminal] > *) {
      transition: none;
    }
  }
</style>
