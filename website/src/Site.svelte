<script lang="ts">
  // The site is hui: its pages are in the host list, next to a few invented servers to try it on.
  import { onMount, tick, type Component } from "svelte";
  import House from "@lucide/svelte/icons/house";
  import ImageIcon from "@lucide/svelte/icons/image";
  import Keyboard from "@lucide/svelte/icons/keyboard";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import Box from "@lucide/svelte/icons/container";
  import FolderTree from "@lucide/svelte/icons/folder-tree";
  import Moon from "@lucide/svelte/icons/moon";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import Plus from "@lucide/svelte/icons/plus";
  import Search from "@lucide/svelte/icons/search";
  import Terminal from "@lucide/svelte/icons/square-terminal";
  import Sun from "@lucide/svelte/icons/sun";
  import X from "@lucide/svelte/icons/x";
  import { Demo, PAGES, TITLES, type Page } from "./demo/demo.svelte";
  import Docker from "./demo/Docker.svelte";
  import Files from "./demo/Files.svelte";
  import Palette from "./demo/Palette.svelte";
  import Shell from "./demo/Shell.svelte";
  import { HOSTS } from "./demo/server";
  import Backdrop from "./lib/Backdrop.svelte";
  import Rabbit from "./lib/Rabbit.svelte";
  import { REPO, version } from "./lib/release";
  import { ARTS, scene } from "./lib/scene.svelte";
  import Backdrops from "./pages/Backdrops.svelte";
  import Download from "./pages/Download.svelte";
  import Home from "./pages/Home.svelte";
  import Keys from "./pages/Keys.svelte";
  import rabbit from "./rabbit.webp";

  const demo = new Demo();
  const tab = $derived(demo.tab);
  const ICONS = { shell: Terminal, files: FolderTree, docker: Box };
  // Some pages need nothing from the window, so their props differ.
  const VIEWS: Record<Page, Component<any>> = { hui: Home, download: Download, backdrops: Backdrops, keys: Keys };
  const PAGE_ICONS = { hui: House, download: DownloadIcon, backdrops: ImageIcon, keys: Keyboard };
  const NOTES: Record<Page, string> = { hui: "", download: version ?? "", backdrops: String(ARTS.length), keys: "" };
  const MODES = { shell: "Terminal", files: "Files", docker: "Docker" };

  let list = $state<HTMLElement>();
  let view = $state<HTMLElement>();

  const LEADER: { key: string; label: string; run: () => void }[] = [
    { key: "o", label: "Host list", run: () => toList() },
    { key: "n", label: "New shell", run: () => demo.here("shell", true) },
    { key: "f", label: "Files here", run: () => demo.here("files") },
    { key: "c", label: "Docker", run: () => demo.here("docker") },
    { key: "w", label: "Close tab", run: () => tab && demo.close(tab.id) },
    { key: "l", label: "Next tab", run: () => demo.step(1) },
    { key: "h", label: "Previous tab", run: () => demo.step(-1) },
    { key: "Tab", label: "Last tab", run: () => demo.back() },
    { key: "b", label: "Sidebar", run: () => (demo.sidebar = !demo.sidebar) },
    { key: "p", label: "Palette", run: () => (demo.palette = true) },
    { key: "?", label: "Every key", run: () => demo.show("keys") },
  ];

  /** The keyboard follows the tab, as in the app. */
  async function toTab(): Promise<void> {
    await tick();
    (view?.querySelector<HTMLElement>("[data-focus]") ?? view)?.focus({ preventScroll: true });
  }
  function toList(): void {
    demo.sidebar = true;
    void tick().then(() => list?.querySelector<HTMLElement>(".here, button")?.focus());
  }
  function act(run: () => void): void {
    demo.leader = false;
    run();
    if (!demo.palette) void toTab();
  }

  let lastEsc = 0;
  function onkeydown(e: KeyboardEvent): void {
    if (demo.leader) {
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const chosen = LEADER.find((l) => l.key === e.key);
      const nth = demo.tabs[Number(e.key) - 1];
      if (chosen) act(chosen.run);
      else if (nth) act(() => demo.activate(nth.id));
      else demo.leader = false;
    } else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === "o") {
      e.preventDefault();
      demo.leader = true;
    } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "p") {
      e.preventDefault();
      demo.palette = true;
    } else if (e.key === "Escape" && !demo.palette) {
      if (e.timeStamp - lastEsc < 500) toList();
      lastEsc = e.timeStamp;
    }
  }
  function onlistkey(e: KeyboardEvent): void {
    const by = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[e.key];
    if (!by || !list || e.ctrlKey) return;
    e.preventDefault();
    const rows = [...list.querySelectorAll<HTMLElement>("button")];
    rows[(rows.indexOf(document.activeElement as HTMLElement) + by + rows.length) % rows.length].focus();
  }

  // Each page has an address, so a link can go straight to the download.
  function follow(): void {
    const page = PAGES.find((p) => p === location.hash.slice(1));
    if (page) demo.show(page);
  }
  onMount(() => {
    scene.start();
    follow();
  });
  $effect(() => {
    const page = tab?.page;
    if (page && location.hash.slice(1) !== page && (page !== "hui" || location.hash)) history.replaceState(null, "", `#${page}`);
  });
</script>

<svelte:window onkeydowncapture={onkeydown} onhashchange={follow} />

<Backdrop clear={!tab || tab.page === "hui" || tab.page === "backdrops"} />

<div class="app">
  <header>
    <button type="button" class="icon side" aria-label="Toggle the sidebar" onclick={() => (demo.sidebar = !demo.sidebar)}><PanelLeft size={16} /></button>
    <button type="button" class="name" onclick={() => act(() => demo.show("hui"))}><img src={rabbit} alt="" width="30" height="20" />hui</button>
    {#if tab}
      <span class="where">{#if tab.page}{tab.page === "hui" ? "" : TITLES[tab.page]}{:else}<i class="dot on"></i><b>{tab.host.name}</b>{tab.kind}{/if}</span>
    {/if}
    <button type="button" class="search" onclick={() => (demo.palette = true)}>
      <Search size={14} /><span>Search hosts and actions…</span><kbd>Ctrl+Shift+P</kbd>
    </button>
    <button type="button" class="icon" aria-label={scene.dark ? "Switch to day" : "Switch to night"} onclick={(e) => scene.toggleDark(e)}>
      {#if scene.dark}<Sun size={16} />{:else}<Moon size={16} />{/if}
    </button>
  </header>

  <div class={["body", { folded: !demo.sidebar }]}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <aside aria-label="Menu" bind:this={list} onkeydown={onlistkey}>
      <div>
        {#each PAGES as page (page)}
          {const Icon = $derived(PAGE_ICONS[page])}
          <button type="button" class={["entry", { here: tab?.page === page }]} onclick={() => act(() => demo.show(page))}>
            <Icon size={18} />{TITLES[page]}<small>{NOTES[page]}</small>
          </button>
        {/each}
        <p>Try hui on a made-up server</p>
        {#each HOSTS as host (host.name)}
          <button type="button" class={["host", { here: !tab?.page && tab?.host.name === host.name }]} onclick={() => act(() => demo.open(host.name, "shell"))}>
            <i class={["dot", { on: demo.isOpen(host.name) }]}></i>{host.name}<small>{host.address}</small>
          </button>
        {/each}
      </div>
    </aside>

    <main class={{ clear: !tab || tab.page === "hui", half: tab?.page === "backdrops" }}>
      <nav aria-label="Tabs" class={{ pages: demo.tabs.length === PAGES.length }}>
        {#each demo.tabs as t (t.id)}
          {const Icon = $derived(ICONS[t.kind])}
          {const title = $derived(t.page ? TITLES[t.page] : t.host.name)}
          <span class={["tab", { here: t.id === demo.active, fixed: t.page }]} {@attach (el) => void (t.id === demo.active && el.parentElement?.scrollTo({ left: el.offsetLeft - 60, behavior: "smooth" }))}>
            <button type="button" aria-current={t.id === demo.active ? "page" : undefined} onclick={() => act(() => demo.activate(t.id))}>{#if !t.page}<Icon size={14} />{/if}{title}{#if !t.page && t.kind !== "shell"}<em>{t.kind}</em>{/if}</button>
            {#if !t.page}<button type="button" class="close" aria-label="Close {title}" onclick={() => demo.close(t.id)}><X size={12} /></button>{/if}
          </span>
        {/each}
        <button type="button" class="icon" aria-label="New shell" onclick={() => act(() => demo.here("shell", true))}><Plus size={15} /></button>
      </nav>
      <div class="view" bind:this={view} tabindex="-1">
        {#if tab}
          {#key tab.id}
            {#if tab.page}
              {const View = $derived(VIEWS[tab.page])}
              <div class="page"><View {demo} open={act} /></div>
            {:else if tab.kind === "shell"}<Shell {demo} {tab} />{:else if tab.kind === "files"}<Files {demo} />{:else}<Docker {demo} />{/if}
          {/key}
        {/if}
      </div>
    </main>
  </div>

  <footer>
    <button type="button" class="mode" onclick={() => (demo.leader = !demo.leader)}>{demo.leader ? "Leader" : !tab || tab.page ? "Page" : MODES[tab.kind]}</button>
    <span class="far"><kbd>Ctrl+O</kbd> leader</span><span class="far"><kbd>Esc</kbd> <kbd>Esc</kbd> hosts</span>
    {#if tab && !tab.page}<span class="far address">{tab.host.user}@{tab.host.address}</span><span class="ok">4 ms</span>{/if}
    <span class="links"><a href={REPO}>GitHub</a><a href="{REPO}/blob/main/CHANGELOG.md">Changelog</a><a class="far" href="{REPO}/issues">Issues</a><a class="far" href="{REPO}/blob/main/LICENSE">MIT</a></span>
  </footer>

  <nav class="bottom" aria-label="Pages">
    {#each PAGES as page (page)}
      {const Icon = $derived(PAGE_ICONS[page])}
      <button type="button" aria-current={tab?.page === page ? "page" : undefined} onclick={() => act(() => demo.show(page))}><Icon size={21} />{TITLES[page]}</button>
    {/each}
  </nav>

  {#if demo.leader}
    <div class="leader" role="menu" aria-label="Leader">
      {#each LEADER as l (l.key)}
        <button type="button" role="menuitem" onclick={() => act(l.run)}><kbd>{l.key}</kbd>{l.label}</button>
      {/each}
    </div>
  {/if}
  {#if demo.palette}
    <Palette {demo} onclose={() => ((demo.palette = false), void toTab())} />
  {/if}
</div>
<Rabbit />

<style>
  .app {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100dvh;
    font-size: 14px;
    line-height: 1.4;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 48px;
    padding: 0 10px;
    flex: none;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: 7px;
    flex: none;
  }
  .icon:hover,
  .name:hover {
    background: var(--color-hover);
  }
  .name {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 8px;
    border-radius: 7px;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.03em;
  }
  .where {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--color-ink-2);
    white-space: nowrap;
  }
  .where b {
    color: var(--color-ink);
    font-weight: 600;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-rule-2);
    flex: none;
    transition: background 300ms;
  }
  .dot.on {
    background: var(--color-ok);
  }
  .search {
    display: flex;
    align-items: center;
    gap: 9px;
    width: min(400px, 34vw);
    height: 33px;
    margin-left: auto;
    padding: 0 6px 0 12px;
    border-radius: 8px;
    background: color-mix(in oklab, var(--color-paper-2) 60%, transparent);
    color: var(--color-ink-2);
    white-space: nowrap;
  }
  .search span {
    flex: 1;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
  }

  .body {
    position: relative;
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    flex: 1;
    min-height: 0;
    transition: grid-template-columns 300ms var(--ease);
  }
  .body.folded {
    grid-template-columns: 8px minmax(0, 1fr);
  }
  aside {
    overflow: hidden;
  }
  aside > div {
    display: flex;
    flex-direction: column;
    width: 250px;
    height: 100%;
    padding: 0 8px 8px;
    overflow: auto;
    scrollbar-width: none;
  }
  .folded aside {
    visibility: hidden;
  }
  aside p {
    display: flex;
    margin: 26px 12px 7px;
    color: var(--color-ink-2);
    font-size: 13px;
    font-weight: 500;
  }
  .entry {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 42px;
    padding: 0 12px;
    border-radius: 9px;
    font-size: 16px;
    font-weight: 600;
    text-align: left;
    flex: none;
  }
  .entry small {
    margin-left: auto;
    color: var(--color-ink-2);
    font: 13px var(--font-outlier);
  }
  .host {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 33px;
    padding: 0 11px;
    border-radius: 8px;
    font-weight: 500;
    text-align: left;
    flex: none;
  }
  .host small {
    margin-left: auto;
    color: var(--color-ink-2);
    font: 12.5px var(--font-outlier);
  }
  .entry:hover,
  .host:hover {
    background: var(--color-hover);
  }
  .entry.here,
  .host.here {
    background: rgb(255 255 255 / 0.15);
  }
  :global(html:not(.dark)) :is(.entry, .host).here {
    background: rgb(255 255 255 / 0.62);
  }

  main {
    --fill: 93%;
    display: flex;
    flex-direction: column;
    min-width: 0;
    margin-right: 8px;
    overflow: hidden;
    border-radius: 10px;
    background: color-mix(in oklab, var(--color-paper-3) var(--fill), transparent);
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.07),
      0 0 0 1px rgb(0 0 0 / 0.14);
    transition: background 400ms;
  }
  main.clear {
    --fill: 12%;
  }
  main.half {
    --fill: 45%;
  }
  main nav {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 44px;
    padding: 0 7px;
    overflow-x: auto;
    scrollbar-width: none;
    flex: none;
  }
  .tab {
    display: flex;
    align-items: center;
    height: 31px;
    padding-right: 5px;
    border-radius: 7px;
    color: var(--color-ink-2);
    white-space: nowrap;
    animation: tab 240ms var(--ease);
  }
  .tab button {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 100%;
    padding: 0 6px 0 11px;
  }
  .tab.fixed {
    padding-right: 0;
  }
  .tab.fixed button {
    padding-inline: 13px;
  }
  .tab em {
    font-style: normal;
    opacity: 0.7;
  }
  .tab .close {
    height: 20px;
    padding: 0 4px;
    border-radius: 5px;
    opacity: 0.6;
  }
  .tab .close:hover {
    background: var(--color-hover);
    opacity: 1;
  }
  .tab.here {
    background: color-mix(in oklab, var(--color-paper-2) 75%, transparent);
    color: var(--color-ink);
    box-shadow: var(--shadow-raise);
  }
  @keyframes tab {
    from {
      opacity: 0;
      transform: translateX(-10px);
    }
  }
  .view {
    container-type: inline-size;
    position: relative;
    flex: 1;
    min-height: 0;
    outline: none;
  }
  .page {
    height: 100%;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--color-rule-2) transparent;
    font-size: 16px;
    line-height: 1.55;
  }
  footer {
    display: flex;
    align-items: center;
    gap: 14px;
    height: 36px;
    padding: 0 14px 0 10px;
    color: var(--color-ink-2);
    font-size: 13px;
    white-space: nowrap;
    flex: none;
  }
  .mode {
    padding: 3px 9px;
    border-radius: 5px;
    background: var(--color-accent-soft);
    color: var(--color-accent-text);
    font-weight: 600;
  }
  .address,
  .ok {
    font-family: var(--font-outlier);
  }
  .ok {
    color: var(--color-ok);
  }
  .links {
    display: flex;
    gap: 16px;
    margin-left: auto;
  }
  .links a {
    text-decoration: none;
  }
  .links a:hover {
    color: var(--color-ink);
    text-decoration: underline;
  }

  .leader {
    position: absolute;
    left: 10px;
    bottom: 42px;
    z-index: 3;
    display: grid;
    grid-template-columns: repeat(3, auto);
    gap: 2px 8px;
    padding: 10px;
    border-radius: 11px;
    background: var(--color-paper-2);
    box-shadow: var(--shadow-float);
    animation: menu 150ms var(--ease);
  }
  @keyframes menu {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
  .leader button {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 10px;
    border-radius: 7px;
  }
  .leader button:hover {
    background: var(--color-hover);
  }

  .bottom {
    display: none;
  }

  @media (max-width: 760px) {
    .body,
    .body.folded {
      grid-template-columns: minmax(0, 1fr);
    }
    main {
      margin-inline: 6px;
    }
    aside,
    .side,
    footer,
    main nav.pages,
    main .tab.fixed {
      display: none;
    }
    /* The pages are at the thumb; the tabs above are only the servers one has opened. */
    .bottom {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      padding: 6px 6px max(6px, env(safe-area-inset-bottom));
      flex: none;
    }
    .bottom button {
      display: grid;
      justify-items: center;
      gap: 3px;
      padding: 7px 0;
      border-radius: 10px;
      color: var(--color-ink-2);
      font-size: 13px;
      font-weight: 500;
    }
    .bottom [aria-current] {
      background: var(--color-hover);
      color: var(--color-ink);
    }
    .name {
      font-size: 19px;
    }
    .search {
      width: 36px;
      padding: 0 11px;
    }
    .search span,
    .search kbd {
      display: none;
    }
    .leader {
      right: 10px;
      bottom: 78px;
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
