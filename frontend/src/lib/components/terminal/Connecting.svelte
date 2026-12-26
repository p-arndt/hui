<script lang="ts">
  import { untrack } from "svelte";
  import LaptopIcon from "@lucide/svelte/icons/laptop";
  import ServerIcon from "@lucide/svelte/icons/server";
  import { ws, type Tab } from "$lib/state/workspace.svelte";
  import { addressOf, asStatus } from "$lib/status";

  let { tab }: { tab: Tab } = $props();

  const host = $derived(ws.hosts.find((h) => h.alias === tab.alias));
  // The host is up once the backend reports it; the shell is the last step before the reveal.
  const linked = $derived(asStatus(ws.statuses[tab.alias]) === "connected");
  // On a connected host a shell is there within a few round trips, so the graphic waits: it would only
  // start and be cut off. A new connection takes longer and says so soon.
  const wait = untrack(() => linked) ? "800ms" : "160ms";
  const stage = $derived(linked ? "Opening shell" : `Connecting to ${tab.alias}`);
</script>

<div class="connecting" class:linked style:--wait={wait} role="status" aria-live="polite">
  <div class="stage-row">
    <div class="node">
      <LaptopIcon class="size-5" />
    </div>

    <div class="wire" aria-hidden="true">
      <span class="pulse"></span>
      <span class="pulse"></span>
      <span class="pulse"></span>
    </div>

    <div class="node remote">
      <span class="ring" aria-hidden="true"></span>
      <span class="ring" aria-hidden="true"></span>
      <ServerIcon class="size-5" />
    </div>
  </div>

  <div class="caption">
    {#key stage}
      <p class="label">{stage}<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></p>
    {/key}
    {#if host}
      <p class="measured address">{addressOf(host)}</p>
    {/if}
  </div>
</div>

<style>
  .connecting {
    --wire: 9rem;
    --dur-pulse: 1.6s;
    display: flex;
    height: 100%;
    width: 100%;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.75rem;
    color: var(--color-muted);
    animation: enter var(--dur-long) var(--ease-out) var(--wait) both;
  }

  .stage-row {
    display: flex;
    align-items: center;
  }

  .node {
    position: relative;
    display: grid;
    place-items: center;
    width: 3rem;
    height: 3rem;
    border-radius: 0.875rem;
    border: 1px solid var(--color-rule-2);
    background: color-mix(in oklab, var(--color-paper-2) 85%, transparent);
    color: var(--color-ink-2);
    box-shadow: var(--shadow-panel);
    transition:
      color 400ms var(--ease-out),
      border-color 400ms var(--ease-out);
  }

  .remote {
    color: var(--color-accent-text);
    border-color: color-mix(in oklab, var(--color-accent) 45%, var(--color-rule-2));
  }
  .linked .remote {
    color: var(--color-ok);
    border-color: color-mix(in oklab, var(--color-ok) 50%, var(--color-rule-2));
  }

  .ring {
    position: absolute;
    inset: -1px;
    border-radius: inherit;
    border: 1px solid var(--color-accent);
    opacity: 0;
    animation: ring 2.4s var(--ease-out) infinite;
  }
  .ring + .ring {
    animation-delay: 1.2s;
  }
  .linked .ring {
    border-color: var(--color-ok);
  }

  .wire {
    position: relative;
    width: var(--wire);
    height: 2px;
    margin-inline: 0.75rem;
    border-radius: 999px;
    overflow: hidden;
    mask-image: linear-gradient(90deg, transparent, black 12%, black 88%, transparent);
    background: repeating-linear-gradient(
      90deg,
      var(--color-rule-2) 0 4px,
      transparent 4px 9px
    );
    transition: background 400ms var(--ease-out);
  }
  .linked .wire {
    background: color-mix(in oklab, var(--color-ok) 40%, var(--color-rule-2));
  }

  .pulse {
    position: absolute;
    top: 0;
    left: 0;
    width: 3rem;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, transparent, var(--color-accent) 70%, color-mix(in oklab, var(--color-accent) 40%, white));
    transform: translateX(-3rem);
    animation: travel var(--dur-pulse) cubic-bezier(0.45, 0, 0.25, 1) infinite;
  }
  .pulse:nth-child(2) {
    animation-delay: calc(var(--dur-pulse) / 3);
  }
  .pulse:nth-child(3) {
    animation-delay: calc(var(--dur-pulse) * 2 / 3);
  }
  .linked .pulse {
    background: linear-gradient(90deg, transparent, var(--color-ok) 70%, color-mix(in oklab, var(--color-ok) 40%, white));
    animation-duration: 0.9s;
  }

  .caption {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    min-height: 2.5rem;
  }

  .label {
    font-size: 13px;
    color: var(--color-ink-2);
    animation: swap 320ms var(--ease-out) both;
  }

  .dots i {
    font-style: normal;
    animation: dot 1.2s ease-in-out infinite;
  }
  .dots i:nth-child(2) {
    animation-delay: 0.15s;
  }
  .dots i:nth-child(3) {
    animation-delay: 0.3s;
  }

  .address {
    font-size: 12px;
    color: var(--color-muted);
  }

  @keyframes enter {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.98);
      filter: blur(4px);
    }
  }

  @keyframes swap {
    from {
      opacity: 0;
      transform: translateY(4px);
      filter: blur(2px);
    }
  }

  @keyframes travel {
    to {
      transform: translateX(var(--wire));
    }
  }

  @keyframes ring {
    0% {
      opacity: 0.55;
      transform: scale(1);
    }
    100% {
      opacity: 0;
      transform: scale(1.55);
    }
  }

  @keyframes dot {
    0%,
    100% {
      opacity: 0.2;
    }
    40% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .connecting,
    .label,
    .ring,
    .pulse,
    .dots i {
      animation: none;
    }
    .ring,
    .pulse {
      display: none;
    }
  }
</style>
