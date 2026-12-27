<script lang="ts">
  import { onMount } from "svelte";
  import { desktop } from "../lib/desktop.svelte";
  import { hop } from "../lib/Rabbit.svelte";
  import { PLATFORMS, detectOs, fileOf, sizeOf, type Os } from "../lib/release";
  import rabbit from "../rabbit.webp";

  let os = $state<Os | null>(null);
  let turn = $state(0);
  onMount(() => {
    os = detectOs();
    turn = 1;
  });
  const here = $derived(PLATFORMS.find((p) => p.os === os));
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
      <button type="button" onclick={() => desktop.show("download")}>{[sizeOf(here.os), "other systems"].filter(Boolean).join(", ")}</button>
    {:else}
      <a class="go" href="#download">Download</a><span>Windows, macOS, Linux</span>
    {/if}
  </p>

  <p class="try">hui is open right here. The servers in it are made up, so click around and type something. <button type="button" onclick={() => desktop.show("features")}>Everything it can do</button> is in the bar below.</p>
</div>

<style>
  .home {
    container-type: inline-size;
    width: calc(34% - 26px);
    height: 100%;
    overflow: auto;
    scrollbar-width: none;
    padding: clamp(20px, 5vh, 56px) 28px 0 clamp(22px, 2.6vw, 44px);
  }
  .word {
    position: relative;
    display: flex;
    margin-left: -0.05em;
    padding: 0;
    font-size: min(clamp(120px, 24vh, 230px), 43cqw);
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
    font-size: clamp(24px, 8cqw, 36px);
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
    padding-block: 8px;
  }
  .get button,
  .try button {
    padding-inline: 0;
    text-decoration: underline;
    text-decoration-color: color-mix(in oklab, currentColor 35%, transparent);
    text-underline-offset: 4px;
  }
  .try {
    margin-top: 30px;
    color: var(--color-ink-2);
  }
  @media (max-width: 1000px) {
    .home {
      width: auto;
      height: auto;
      padding: 26px 20px 24px;
    }
    .try {
      margin-top: 22px;
    }
  }
</style>
