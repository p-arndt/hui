<script lang="ts">
  // A computer on a desk with hui open on it. The rest of the site are programs in its taskbar.
  import { onMount, type Component } from "svelte";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import BookOpen from "@lucide/svelte/icons/book-open";
  import Info from "@lucide/svelte/icons/info";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import ImageIcon from "@lucide/svelte/icons/image";
  import Keyboard from "@lucide/svelte/icons/keyboard";
  import Moon from "@lucide/svelte/icons/moon";
  import Sun from "@lucide/svelte/icons/sun";
  import X from "@lucide/svelte/icons/x";
  import { AMBIENT, paintAmbient } from "$lib/components/art/ambient";
  import { Demo } from "./demo/demo.svelte";
  import Window from "./demo/Window.svelte";
  import Backdrop from "./lib/Backdrop.svelte";
  import { PROGRAMS, TITLES, desktop, drag, type Program } from "./lib/desktop.svelte";
  import Rabbit from "./lib/Rabbit.svelte";
  import { scene } from "./lib/scene.svelte";
  import Backdrops from "./pages/Backdrops.svelte";
  import Download from "./pages/Download.svelte";
  import Home from "./pages/Home.svelte";
  import Keys from "./pages/Keys.svelte";
  import About from "./pages/About.svelte";
  import Features from "./pages/Features.svelte";
  import Guide from "./pages/Guide.svelte";

  const demo = new Demo();
  type Other = Exclude<Program, "hui">;
  const OTHERS = PROGRAMS.filter((p): p is Other => p !== "hui");
  // Some need nothing from the outside, so their props differ.
  const VIEWS: Record<Other, Component<any>> = { features: Features, download: Download, guide: Guide, keys: Keys, backdrops: Backdrops, about: About };
  const ICONS: Record<Other, typeof Sun> = { features: ListChecks, download: DownloadIcon, guide: BookOpen, keys: Keyboard, backdrops: ImageIcon, about: Info };

  let clock = $state("");
  let small = $state(false);
  /** The address has been read, so it may be written. */
  let ready = $state(false);

  // Each program has an address, so a link can go straight to the download.
  function follow(): void {
    const p = PROGRAMS.find((x) => x === location.hash.slice(1));
    if (p) desktop.show(p);
  }
  onMount(() => {
    scene.start();
    follow();
    ready = true;
    const tick = () => (clock = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    tick();
    const t = setInterval(tick, 5000);
    const narrow = matchMedia("(max-width: 1000px)");
    const fit = () => (small = narrow.matches);
    fit();
    narrow.addEventListener("change", fit);
    return () => {
      clearInterval(t);
      narrow.removeEventListener("change", fit);
    };
  });
  $effect(() => {
    if (!ready) return;
    const at = desktop.front && desktop.front !== "hui" ? `#${desktop.front}` : "";
    if (location.hash !== at) history.replaceState(null, "", at || location.pathname + location.search);
  });

  function launch(p: Program): void {
    // On a phone hui is part of the desktop: its button puts the others away and goes there.
    if (small && p === "hui") {
      desktop.open = ["hui"];
      document.querySelector("[data-window=hui]")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (small) desktop.open = desktop.front === p ? ["hui"] : ["hui", p];
    else desktop.toggle(p);
  }
  const place = (p: Program) => {
    const at = desktop.moved[p] ?? { x: 0, y: 0 };
    return `z-index: ${desktop.open.indexOf(p) + 1}; translate: ${at.x}px ${at.y}px`;
  };
  function onkeydown(e: KeyboardEvent): void {
    if (e.key === "Escape" && desktop.front && desktop.front !== "hui") desktop.close(desktop.front);
  }
  const glow = (image: HTMLImageElement | null, dark: boolean) => (canvas: HTMLCanvasElement) => {
    if (image) paintAmbient(canvas, image, dark ? 1.5 : 1.4);
  };
</script>

<svelte:window onhashchange={follow} {onkeydown} />

<div class="room">
  <!-- The screen lights the wall and the desk. -->
  <canvas class="glow" width={AMBIENT.width} height={AMBIENT.height} aria-hidden="true" {@attach glow(scene.image, scene.dark)}></canvas>
  <div class="desk" aria-hidden="true"></div>
  <div class="stand" aria-hidden="true"></div>

  <div class="monitor">
    <div class="screen" data-screen>
      <Backdrop />
      <div class="desktop">
        <Home />
        {#if desktop.open.includes("hui") || small}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class={["window", "hui", { wide: desktop.wide }]} data-window="hui" style={place("hui")} onpointerdown={() => desktop.show("hui")}><Window {demo} /></div>
        {/if}
        {#each OTHERS as p (p)}
          {#if desktop.open.includes(p)}
            {const View = $derived(VIEWS[p])}
            {const Icon = $derived(ICONS[p])}
            <section class={["window", "other", p]} data-window={p} aria-label={TITLES[p]} style={place(p)} onpointerdown={() => desktop.show(p)}>
              <header {@attach drag(p)}><Icon size={15} />{TITLES[p]}<button type="button" aria-label="Close {TITLES[p]}" onclick={() => desktop.close(p)}><X size={16} /></button></header>
              <div class="view"><View {demo} open={(run: () => void) => (small && (desktop.open = ["hui"]), desktop.show("hui"), run())} /></div>
            </section>
          {/if}
        {/each}
      </div>

      <nav class="taskbar" aria-label="Programs">
        {#each PROGRAMS as p (p)}
          <button type="button" class={{ open: desktop.open.includes(p), front: desktop.front === p }} aria-pressed={desktop.open.includes(p)} onclick={() => launch(p)}>
            {#if p === "hui"}<img src="./icon.png" alt="" width="26" height="26" />{:else}{const Icon = $derived(ICONS[p])}<Icon size={20} />{/if}<span>{TITLES[p]}</span>
          </button>
        {/each}
        <span class="tray">
          <button type="button" aria-label={scene.dark ? "Switch to day" : "Switch to night"} onclick={(e) => scene.toggleDark(e)}>
            {#if scene.dark}<Sun size={18} />{:else}<Moon size={18} />{/if}
          </button>
          <time>{clock}</time>
        </span>
      </nav>
    </div>
    <i class="power" aria-hidden="true"></i>
  </div>
</div>
<Rabbit />

<style>
  .room {
    --side: clamp(16px, 3.2vw, 64px);
    --foot: clamp(64px, 11vh, 112px);
    position: relative;
    height: 100dvh;
    overflow: hidden;
    background: oklch(13% 0.014 var(--art-h));
  }
  :global(html:not(.dark)) .room {
    background: oklch(91% 0.025 var(--art-h));
  }
  .room > * {
    position: absolute;
  }
  .glow {
    inset: -6%;
    width: 112%;
    height: 112%;
    opacity: 0.5;
    transform: scaleX(-1);
  }
  .desk {
    inset: auto 0 0;
    height: calc(var(--foot) * 0.62);
    background: linear-gradient(oklch(25% 0.03 var(--art-h) / 0.95), oklch(12% 0.015 var(--art-h)));
    box-shadow:
      inset 0 1px 0 oklch(80% 0.06 var(--art-h) / 0.35),
      inset 0 26px 40px -22px oklch(75% 0.13 var(--accent-h) / 0.45);
  }
  :global(html:not(.dark)) .desk {
    background: linear-gradient(oklch(86% 0.03 var(--art-h)), oklch(78% 0.035 var(--art-h)));
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.8);
  }
  /* The neck, and the foot it stands on. */
  .stand {
    left: 50%;
    bottom: calc(var(--foot) * 0.3);
    width: clamp(90px, 10vw, 150px);
    height: var(--foot);
    transform: translateX(-50%);
    background: linear-gradient(to right, #15171b, #3a3e46 30%, #24272d 70%, #101215);
  }
  .stand::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: -9px;
    width: 250%;
    height: 16px;
    transform: translateX(-50%);
    border-radius: 9px 9px 5px 5px;
    background: linear-gradient(#4a4f59, #1b1d22 45%);
    box-shadow: 0 14px 20px rgb(0 0 0 / 0.5);
  }
  .monitor {
    inset: clamp(12px, 2.4vh, 26px) var(--side) var(--foot);
    padding: 11px 11px 24px;
    border-radius: 20px;
    background: linear-gradient(#26292f, #131519 12%, #0d0e11);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.22),
      inset 0 0 0 1px rgb(255 255 255 / 0.06),
      0 30px 60px -20px rgb(0 0 0 / 0.65),
      0 0 130px -20px oklch(65% 0.13 var(--accent-h) / 0.4);
  }
  .power {
    position: absolute;
    right: 26px;
    bottom: 10px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--color-accent);
    box-shadow: 0 0 8px var(--color-accent);
  }
  .screen {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    border-radius: 10px;
    background: #000;
  }
  .desktop {
    position: relative;
    flex: 1;
    min-height: 0;
  }

  .window {
    position: absolute;
  }
  .window.hui {
    top: 26px;
    right: 26px;
    bottom: 22px;
    width: min(66%, 1180px);
  }
  .window.wide {
    inset: 0;
    width: auto;
    translate: none !important;
  }
  .other {
    display: flex;
    flex-direction: column;
    top: 5%;
    left: 20%;
    width: min(900px, 76%);
    max-height: 91%;
    overflow: hidden;
    border-radius: 13px;
    background: var(--color-paper-3);
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.09),
      0 0 0 1px rgb(0 0 0 / 0.3),
      0 34px 80px -16px rgb(0 0 0 / 0.8);
  }
  .backdrops {
    left: 12%;
    width: min(860px, 76%);
  }
  .keys {
    left: 24%;
    width: min(820px, 72%);
  }
  .guide {
    left: 26%;
    width: min(740px, 70%);
  }
  .about {
    left: 30%;
    width: min(640px, 66%);
  }
  .other header {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 44px;
    padding: 0 6px 0 16px;
    font-size: 14px;
    font-weight: 600;
    touch-action: none;
    user-select: none;
    flex: none;
  }
  .other header button {
    display: grid;
    place-items: center;
    width: 36px;
    height: 34px;
    margin-left: auto;
    border-radius: 8px;
  }
  .other header button:hover {
    background: var(--color-bad-fill);
    color: #fff;
  }
  .view {
    container-type: inline-size;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--color-rule-2) transparent;
  }

  .taskbar {
    position: relative;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 58px;
    padding: 0 14px;
    background: color-mix(in oklab, var(--color-paper-2) 95%, transparent);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.1);
    flex: none;
  }
  .taskbar button {
    position: relative;
    display: flex;
    align-items: center;
    gap: 9px;
    height: 44px;
    padding: 0 15px;
    border-radius: 9px;
    font-size: 15px;
    font-weight: 500;
  }
  .taskbar img {
    border-radius: 6px;
  }
  .taskbar button:hover,
  .taskbar .front {
    background: var(--color-hover);
  }
  .taskbar .open::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: 2px;
    width: 8px;
    height: 3px;
    border-radius: 3px;
    background: var(--color-ink-2);
    transform: translateX(-50%);
    transition: width 200ms;
  }
  .taskbar .front::after {
    width: 22px;
    background: var(--color-accent);
  }
  .tray {
    position: absolute;
    right: 14px;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
  }
  .tray button {
    padding: 0 12px;
  }

  /* The screen comes on, then hui opens. */
  @media (prefers-reduced-motion: no-preference) {
    .screen > :global(*) {
      animation: on 900ms ease-out both;
    }
    .window {
      animation: open 380ms var(--ease) both;
    }
    .window.hui {
      animation-delay: 350ms;
    }
  }
  @keyframes on {
    from {
      opacity: 0;
    }
  }
  @keyframes open {
    from {
      opacity: 0;
      transform: translateY(26px) scale(0.95);
    }
  }

  /* Too small for a computer in a room: the screen is the device. */
  @media (max-width: 1000px) {
    .desk,
    .stand,
    .glow,
    .power {
      display: none;
    }
    .monitor {
      inset: 0;
      padding: 0;
      border-radius: 0;
      box-shadow: none;
    }
    .screen {
      border-radius: 0;
    }
    .desktop {
      overflow: auto;
    }
    .window.hui {
      position: relative;
      inset: auto;
      z-index: 0 !important;
      width: auto;
      height: min(560px, 76dvh);
      margin: 0 10px 14px;
      translate: none !important;
    }
    .other {
      position: fixed;
      inset: 8px 8px calc(70px + env(safe-area-inset-bottom));
      width: auto;
      max-height: none;
      translate: none !important;
    }
    .taskbar {
      justify-content: flex-start;
      gap: 0;
      height: auto;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 5px 5px max(5px, env(safe-area-inset-bottom));
      background: var(--color-paper-2);
    }
    .taskbar > button {
      display: grid;
      justify-items: center;
      align-content: center;
      gap: 3px;
      flex: 1 0 54px;
      height: 54px;
      padding: 0;
      font-size: 12px;
      white-space: nowrap;
    }
    .taskbar img {
      width: 21px;
      height: 21px;
    }
    .taskbar .open:not(.front)::after,
    .taskbar .front::after {
      display: none;
    }
    .tray {
      display: none;
    }
  }
</style>
