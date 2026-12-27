<script lang="ts">
  import { onMount } from "svelte";
  import Download from "@lucide/svelte/icons/download";
  import { hop } from "../lib/Rabbit.svelte";
  import { PLATFORMS, detectOs, fileOf, sizeOf, version, type Os } from "../lib/release";

  let os = $state<Os | null>(null);
  onMount(() => (os = detectOs()));
  const here = $derived(PLATFORMS.find((p) => p.os === os));
  const about = $derived(version ? `Version ${[version, here && sizeOf(here.os)].filter(Boolean).join(", ")}. ` : "");
</script>

<section id="top" data-clear>
  <div class="wrap">
    <h1>Every server you run, one window away.</h1>
    <p class="lead">Double-click a host and you're in a shell. Click a file and you're editing it on the server. The next host is a key press away, and everything you left is still connected.</p>
    <div class="actions">
      {#if here}
        <a class="button" href={fileOf(here.os)} onclick={hop}><Download size={18} />Download for {here.name}</a>
        <a class="button quiet" href="#install">Other systems</a>
      {:else}
        <a class="button" href="#install"><Download size={18} />Get hui</a>
      {/if}
    </div>
    <p class="small">
      {about}Free and open source, for Windows, macOS and Linux.
    </p>
  </div>
</section>

<style>
  section {
    display: grid;
    align-items: end;
    min-height: min(74svh, 760px);
    padding: 140px 0 56px;
  }
  h1 {
    max-width: 11.5em;
    font-size: clamp(44px, 7.4vw, 98px);
    font-weight: 700;
    letter-spacing: -0.048em;
    line-height: 0.96;
  }
  .lead {
    margin-top: 26px;
    max-width: 52ch;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 32px;
  }
  .small {
    margin-top: 16px;
    color: var(--color-ink-2);
    font-size: 14px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .wrap > * {
      animation: in 900ms var(--ease) both;
    }
    .lead {
      animation-delay: 90ms !important;
    }
    .actions {
      animation-delay: 170ms !important;
    }
    .small {
      animation-delay: 240ms !important;
    }
  }
  @keyframes in {
    from {
      opacity: 0;
      transform: translateY(30px);
    }
  }
</style>
