<script lang="ts">
  import Moon from "@lucide/svelte/icons/moon";
  import Sun from "@lucide/svelte/icons/sun";
  import ArtCanvas from "../lib/ArtCanvas.svelte";
  import Picker from "../lib/Picker.svelte";
  import { REPO } from "../lib/release";
  import { nameOf, scene } from "../lib/scene.svelte";
  import rabbit from "../rabbit.webp";
</script>

<header>
  <nav aria-label="Main">
    <a class="logo" href="#top"><img src={rabbit} alt="" width="34" height="28" />hui</a>
    <span class="links">
      <a href="#features">Features</a>
      <a href="#keys">Keys</a>
      <a href="#guide">Guide</a>
      <a href={REPO}>GitHub</a>
    </span>
    <button type="button" class="swatch" popovertarget="backdrops-menu" aria-label="Change the backdrop, now {nameOf(scene.art)}">
      <span><ArtCanvas image={scene.image} /></span><em>{nameOf(scene.art)}</em>
    </button>
    <button type="button" class="round" aria-label={scene.dark ? "Switch to day" : "Switch to night"} onclick={(e) => scene.toggleDark(e)}>
      {#if scene.dark}<Sun size={18} />{:else}<Moon size={18} />{/if}
    </button>
    <a class="get" href="#install">Download</a>
  </nav>
</header>
<div id="backdrops-menu" popover><Picker small /></div>

<style>
  header {
    position: fixed;
    inset: 14px 0 auto;
    z-index: 20;
    pointer-events: none;
  }
  nav {
    display: flex;
    align-items: center;
    gap: 8px;
    width: min(1200px, 100% - 28px);
    height: 56px;
    margin: auto;
    padding: 0 7px 0 16px;
    border-radius: 99px;
    background: color-mix(in oklab, var(--color-paper-2) 58%, transparent);
    box-shadow:
      inset 0 1px 1px rgb(255 255 255 / 0.16),
      inset 0 0 0 1px rgb(255 255 255 / 0.05),
      0 14px 36px -16px rgb(0 0 0 / 0.55);
    backdrop-filter: blur(24px) saturate(1.7);
    pointer-events: auto;
  }
  a {
    text-decoration: none;
  }
  .logo {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: -0.04em;
  }
  /* The rabbit is white; by day it needs an edge. */
  :global(html:not(.dark)) .logo img {
    filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.55));
  }
  .logo:hover img {
    animation: jump 480ms var(--ease);
  }
  @keyframes jump {
    40% {
      transform: translate(3px, -9px) rotate(-12deg);
    }
  }
  .links {
    display: flex;
    margin: 0 auto 0 18px;
    font-size: 15px;
  }
  .links a {
    padding: 9px 13px;
    border-radius: 99px;
    color: var(--color-ink-2);
    transition: color 150ms;
  }
  .links a:hover {
    background: var(--color-hover);
    color: var(--color-ink);
  }
  button {
    border: 0;
    background: none;
    color: inherit;
    font: 500 14px var(--font-display);
    cursor: pointer;
  }
  .round {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 50%;
  }
  .swatch {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 42px;
    padding: 0 14px 0 7px;
    border-radius: 99px;
    anchor-name: --swatch;
  }
  .swatch span {
    width: 40px;
    height: 28px;
    overflow: hidden;
    border-radius: 99px;
    box-shadow: 0 0 0 1px rgb(255 255 255 / 0.22);
  }
  .swatch em {
    font-style: normal;
  }
  .round:hover,
  .swatch:hover {
    background: var(--color-hover);
  }
  .get {
    display: flex;
    align-items: center;
    height: 42px;
    padding: 0 20px;
    border-radius: 99px;
    background: var(--color-action);
    color: var(--color-action-ink);
    font-size: 15px;
    font-weight: 600;
  }
  [popover] {
    position: fixed;
    inset: 82px max(14px, (100vw - 1200px) / 2) auto auto;
    width: min(430px, 100vw - 28px);
    padding: 16px;
    border: 0;
    border-radius: 20px;
    background: color-mix(in oklab, var(--color-paper-2) 82%, transparent);
    color: var(--color-ink);
    box-shadow: var(--shadow-float);
    backdrop-filter: blur(30px) saturate(1.6);
    opacity: 0;
    transform: translateY(-10px) scale(0.97);
    transform-origin: top right;
    transition:
      opacity 200ms,
      transform 320ms var(--spring),
      display 320ms allow-discrete,
      overlay 320ms allow-discrete;
  }
  [popover]:popover-open {
    opacity: 1;
    transform: none;
    @starting-style {
      opacity: 0;
      transform: translateY(-10px) scale(0.97);
    }
  }
  @media (max-width: 820px) {
    .links {
      margin-left: auto;
    }
    .links a,
    .swatch em {
      display: none;
    }
    .swatch {
      padding-right: 7px;
    }
  }
</style>
