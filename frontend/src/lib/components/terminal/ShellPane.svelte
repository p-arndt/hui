<script lang="ts">
  import { untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import type { Tab } from "$lib/state/workspace.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import { cn } from "$lib/utils";
  import Connecting from "./Connecting.svelte";

  let { tab, active }: { tab: Tab; active: boolean } = $props();

  // Loaded while the host connects, so the shell never waits for it.
  const terminal = import("./Terminal.svelte");

  // Tabs that open without the placeholder (editors, reconnects) have nothing to reveal.
  let revealed = $state(untrack(() => !tab.connecting));
  // A shell that stays quiet (no prompt yet, a slow motd) is still shown after this long.
  const FALLBACK_MS = 1500;

  const reduce = $derived(prefersReducedMotion.current);
  // The overlay sits on the terminal's own frame, so it takes the frame's colors.
  const frame = $derived(
    settings.terminalStyle === "dark"
      ? "dark bg-[#111418]"
      : settings.terminalStyle === "glass"
        ? "bg-transparent"
        : "bg-work",
  );

  $effect(() => {
    if (tab.connecting || revealed) return;
    const timer = setTimeout(() => (revealed = true), FALLBACK_MS);
    return () => clearTimeout(timer);
  });
</script>

<div class="relative h-full w-full overflow-hidden">
  {#if !tab.connecting}
    <div class={cn("shell h-full w-full", !revealed && "concealed")}>
      {#await terminal then { default: Terminal }}
        <Terminal {tab} {active} onready={() => (revealed = true)} />
      {/await}
    </div>
  {/if}

  {#if !revealed}
    <div class={cn("absolute inset-0 z-10", frame)} out:fade={{ duration: reduce ? 0 : 220, easing: cubicOut }}>
      <Connecting {tab} />
    </div>
  {/if}
</div>

<style>
  .shell {
    transition:
      opacity var(--dur-long) var(--ease-out),
      transform var(--dur-long) var(--ease-out),
      filter var(--dur-long) var(--ease-out);
  }
  .concealed {
    opacity: 0;
    transform: scale(0.99);
    filter: blur(4px);
  }

  @media (prefers-reduced-motion: reduce) {
    .shell {
      transition: none;
    }
  }
</style>
