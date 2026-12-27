<script lang="ts">
  import { onMount } from "svelte";
  import type { Demo } from "../demo/demo.svelte";
  import { hop } from "../lib/Rabbit.svelte";
  import { PLATFORMS, detectOs, fileOf, sizeOf, type Os } from "../lib/release";
  import { ARTS } from "../lib/scene.svelte";
  import rabbit from "../rabbit.webp";

  let { demo, open }: { demo: Demo; open: (run: () => void) => void } = $props();

  let os = $state<Os | null>(null);
  let turn = $state(0);
  onMount(() => {
    os = detectOs();
    turn = 1;
  });
  const here = $derived(PLATFORMS.find((p) => p.os === os));

  const TRY: { does: string; where: string; run: () => void }[] = [
    { does: "Open a shell", where: "prod-web-1", run: () => demo.open("prod-web-1", "shell") },
    {
      does: "Edit a file",
      where: "docker-compose.yml",
      run: () => {
        demo.open("prod-web-1", "files");
        demo.file = "docker-compose.yml";
      },
    },
    { does: "See what Docker is up to", where: "3 containers", run: () => demo.open("prod-web-1", "docker") },
    { does: "Change the backdrop", where: `${ARTS.length} of them`, run: () => demo.show("backdrops") },
  ];
</script>

<div class="home">
  <!-- hop loses its op to the rabbit and gets a ui. -->
  {#key turn}
    <button type="button" class={["word", { play: turn }]} aria-label="hui, from hop and ui. Play it again" onclick={() => turn++}>
      <span class="h">h</span><span class="ends"><span class="op">op</span><span class="ui">ui</span></span>
      <img src={rabbit} alt="" />
    </button>
  {/key}

  <h1>It's <a href="https://github.com/p-arndt/hop">hop</a>, with a ui.</h1>
  <p class="what">hop is an SSH client that lives in your terminal. hui has the same hosts, the same keys and the same engine, in a window: shells in tabs, a file tree you can click, and an editor that saves on the server.</p>

  <p class="get">
    {#if here}
      <a class="go" href={fileOf(here.os)} onclick={hop}>Download for {here.name}</a>
      <button type="button" onclick={() => open(() => demo.show("download"))}>{[sizeOf(here.os), "other systems"].filter(Boolean).join(", ")}</button>
    {:else}
      <a class="go" href="#download">Download</a><span>Windows, macOS, Linux</span>
    {/if}
  </p>

  <ul>
    {#each TRY as t (t.does)}
      <li><button type="button" onclick={() => open(t.run)}>{t.does}<code>{t.where}</code></button></li>
    {/each}
  </ul>

  <div class="rest">
    <p>You are looking at it, more or less. This page is a small copy of hui with invented servers, so open one and type.</p>
    <p>The real one also reconnects after sleep or a lost network, keeps named tunnels, goes through jump hosts, and asks for 2FA codes without storing them. A changed host key is always an error.</p>
    <p>hui is new. It is built and used on Windows every day; macOS and Linux get less testing. If something is off, <a href="https://github.com/p-arndt/hui/issues">open an issue</a>. The source is <a href="https://github.com/p-arndt/hui">on GitHub</a>, MIT licensed.</p>
  </div>
</div>

<style>
  .home {
    max-width: 640px;
    padding: clamp(12px, 3.5vh, 44px) clamp(18px, 4cqw, 56px) 48px;
  }
  .word {
    position: relative;
    display: flex;
    margin-left: -0.05em;
    padding: 0;
    font-size: min(clamp(150px, 30vh, 280px), 40cqw);
    font-weight: 750;
    letter-spacing: -0.035em;
    line-height: 0.95;
  }
  .ends {
    position: relative;
  }
  .ends > * {
    display: inline-block;
  }
  .op {
    position: absolute;
    left: 0;
    opacity: 0;
    color: var(--color-accent-text);
    transform-origin: 70% 90%;
  }
  img {
    position: absolute;
    left: calc(100% + 0.06em);
    bottom: 0.16em;
    width: 0.6em;
    height: auto;
    filter: drop-shadow(0 6px 10px rgb(0 0 0 / 0.4));
  }
  .play .op {
    animation: op 2.5s linear;
  }
  .play .ui {
    animation: ui 2.5s linear;
  }
  .play img {
    animation: leap 2.5s linear;
  }
  @keyframes op {
    0%,
    46% {
      opacity: 1;
      transform: none;
      animation-timing-function: cubic-bezier(0.4, 0, 1, 0.7);
    }
    70% {
      opacity: 0;
      transform: translate(0.9em, 0.5em) rotate(75deg);
    }
    100% {
      opacity: 0;
    }
  }
  @keyframes ui {
    0%,
    54% {
      opacity: 0;
      transform: translateY(-0.55em);
      animation-timing-function: cubic-bezier(0.5, 0, 0.9, 0.6);
    }
    68% {
      opacity: 1;
      transform: scaleY(0.9) translateY(0.05em);
    }
    76% {
      transform: scaleY(1.04) translateY(-0.02em);
    }
    84%,
    100% {
      opacity: 1;
      transform: none;
    }
  }
  @keyframes leap {
    0%,
    28% {
      opacity: 0;
      transform: translate(-2.4em, 0.05em) rotate(8deg);
    }
    32% {
      opacity: 1;
    }
    38% {
      transform: translate(-1.9em, -0.3em) rotate(-12deg);
    }
    45% {
      transform: translate(-1.45em, 0) rotate(10deg);
    }
    56% {
      transform: translate(-0.75em, -0.62em) rotate(-14deg);
    }
    68% {
      transform: translate(-0.1em, 0) rotate(12deg);
    }
    76%,
    100% {
      opacity: 1;
      transform: none;
    }
  }

  h1 {
    margin-top: 18px;
    font-size: clamp(26px, 3cqw + 12px, 38px);
    font-weight: 600;
    letter-spacing: -0.025em;
    line-height: 1.15;
  }
  .what {
    margin-top: 10px;
    font-size: 17px;
  }
  .get {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 16px;
    margin-top: 22px;
    color: var(--color-ink-2);
  }
  .get button {
    padding: 8px 0;
    text-decoration: underline;
    text-decoration-color: color-mix(in oklab, currentColor 35%, transparent);
    text-underline-offset: 4px;
  }
  ul {
    margin: 34px 0 0;
    padding: 0;
    border-top: 1px solid color-mix(in oklab, var(--color-ink) 16%, transparent);
    list-style: none;
  }
  li {
    border-bottom: 1px solid color-mix(in oklab, var(--color-ink) 16%, transparent);
  }
  li button {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 16px;
    width: 100%;
    padding: 11px 0;
    font-weight: 500;
    text-align: left;
    transition: padding 220ms var(--ease);
  }
  li button:hover {
    padding-left: 10px;
  }
  li code {
    white-space: nowrap;
    color: var(--color-accent-text);
    font-size: 14px;
    font-weight: 400;
  }
  .rest {
    margin-top: 32px;
  }
  .rest p + p {
    margin-top: 12px;
  }
</style>
