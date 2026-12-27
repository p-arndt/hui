<script lang="ts">
  // hui itself, near enough to try: the same layout, tokens and backdrop as the app, on invented servers.
  import { onMount, tick } from "svelte";
  import Box from "@lucide/svelte/icons/container";
  import FolderTree from "@lucide/svelte/icons/folder-tree";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import Minus from "@lucide/svelte/icons/minus";
  import Plus from "@lucide/svelte/icons/plus";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Square from "@lucide/svelte/icons/square";
  import Search from "@lucide/svelte/icons/search";
  import Terminal from "@lucide/svelte/icons/square-terminal";
  import X from "@lucide/svelte/icons/x";
  import ArtCanvas from "../lib/ArtCanvas.svelte";
  import { desktop, drag } from "../lib/desktop.svelte";
  import { version } from "../lib/release";
  import { calm, scene } from "../lib/scene.svelte";
  import { Demo } from "./demo.svelte";
  import Docker from "./Docker.svelte";
  import Files from "./Files.svelte";
  import Palette from "./Palette.svelte";
  import Shell from "./Shell.svelte";
  import { FOLDERS, HOSTS } from "./server";

  let { demo }: { demo: Demo } = $props();

  const ICONS = { shell: Terminal, files: FolderTree, docker: Box };
  const HINTS = {
    shell: ["Terminal", "Ctrl+O leader"],
    files: ["Files", "Ctrl+S save"],
    docker: ["Docker", "Click a container for its logs"],
  };
  let query = $state("");
  let folded = $state<Record<string, boolean>>({});
  const found = $derived(HOSTS.filter((h) => h.name.includes(query.trim().toLowerCase())));
  let root = $state<HTMLElement>();
  const tab = $derived(demo.tab);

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
  ];

  /** The keyboard follows the tab, as in the app. */
  async function focusTab(): Promise<void> {
    await tick();
    (root?.querySelector<HTMLElement>("[data-focus]") ?? root)?.focus({ preventScroll: true });
  }
  function toList(): void {
    demo.sidebar = true;
    void tick().then(() => (root?.querySelector<HTMLElement>(".host.here") ?? root?.querySelector<HTMLElement>(".host"))?.focus());
  }
  function act(run: () => void): void {
    demo.leader = false;
    run();
    if (run !== LEADER[0].run && !demo.palette) void focusTab();
  }

  let lastEsc = 0;
  /** hui has the keyboard while it is the window in front. */
  function onkeydown(e: KeyboardEvent): void {
    if (desktop.front !== "hui") return;
    if (demo.leader) {
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const chosen = LEADER.find((l) => l.key === e.key);
      const nth = demo.tabs[Number(e.key) - 1];
      if (chosen) act(chosen.run);
      else act(() => nth && demo.activate(nth.id));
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
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const rows = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(".host")];
    rows[(rows.indexOf(document.activeElement as HTMLElement) + by + rows.length) % rows.length]?.focus();
  }

  onMount(() => {
    if (calm()) return;
    const t = setTimeout(() => void demo.greet(), 2600);
    return () => clearTimeout(t);
  });
</script>

<svelte:window onkeydowncapture={onkeydown} />

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<section class="window" aria-label="hui, a demo with invented servers" tabindex="-1" bind:this={root}>
  <div class="art"><ArtCanvas image={scene.image} /></div>

  <header {@attach drag("hui")}>
    <button type="button" class="icon" aria-label="Toggle the sidebar" onclick={() => (demo.sidebar = !demo.sidebar)}><PanelLeft size={15} /></button>
    <b>hui</b><small class="version">{version ? `v${version}` : ""}</small>
    {#if tab}
      <span class="where"><i class="dot on"></i><strong>{tab.host.name}</strong><span class="kind">{tab.kind}</span></span>
    {/if}
    <button type="button" class="search" onclick={() => (demo.palette = true)}>
      <Search size={14} /><span>Search hosts and actions…</span><kbd>Ctrl+Shift+P</kbd>
    </button>
    <span class="controls">
      <button type="button" class="icon" aria-label="Minimize hui" onclick={() => desktop.close("hui")}><Minus size={15} /></button>
      <button type="button" class="icon" aria-label="Maximize hui" onclick={() => (desktop.wide = !desktop.wide)}><Square size={12} /></button>
      <button type="button" class="icon" aria-label="Close hui" onclick={() => desktop.close("hui")}><X size={15} /></button>
    </span>
  </header>

  <div class={["body", { folded: !demo.sidebar }]}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <aside aria-label="Hosts" onkeydown={onlistkey}>
      <div>
        <p class="title">Hosts<span>{HOSTS.length}</span></p>
        <label class="filter"><Search size={14} /><input bind:value={query} placeholder="Filter…" aria-label="Filter hosts" autocomplete="off" /></label>
        {#each FOLDERS as folder (folder)}
          {const hosts = $derived(found.filter((h) => h.folder === folder))}
          {#if hosts.length}
            <button type="button" class={["folder", { shut: folded[folder] }]} aria-expanded={!folded[folder]} onclick={() => (folded[folder] = !folded[folder])}><ChevronDown size={13} />{folder}<span>{hosts.length}</span></button>
            {#if !folded[folder]}
              {#each hosts as host (host.name)}
                <button type="button" class={["host", { here: tab?.host.name === host.name }]} onclick={() => act(() => demo.open(host.name, "shell"))}>
                  <i class={["dot", { on: demo.isOpen(host.name) }]}></i>{host.name}<small>{host.address}</small>
                </button>
              {/each}
            {/if}
          {/if}
        {/each}
      </div>
    </aside>

    <main>
      <nav aria-label="Tabs">
        {#each demo.tabs as t (t.id)}
          {const Icon = $derived(ICONS[t.kind])}
          <span class={["tab", { here: t.id === demo.active }]}>
            <button type="button" onclick={() => act(() => demo.activate(t.id))}><Icon size={14} />{t.host.name}{#if t.kind !== "shell"}<em>{t.kind}</em>{/if}</button>
            <button type="button" class="close" aria-label="Close {t.host.name} {t.kind}" onclick={() => demo.close(t.id)}><X size={12} /></button>
          </span>
        {/each}
        <button type="button" class="icon" aria-label="New shell" onclick={() => act(() => demo.here("shell", true))}><Plus size={15} /></button>
      </nav>
      <div class="view">
        {#if !tab}
          <div class="empty"><p>Pick a host to open a shell.</p></div>
        {:else}
          {#key tab.id}
            {#if tab.kind === "shell"}<Shell {demo} {tab} />{:else if tab.kind === "files"}<Files {demo} />{:else}<Docker {demo} />{/if}
          {/key}
        {/if}
      </div>
    </main>
  </div>

  <footer>
    {#if tab}
      <span class="mode">{demo.leader ? "Leader" : HINTS[tab.kind][0]}</span>
      <button type="button" class="hint" onclick={() => (tab.kind === "shell" ? (demo.leader = true) : undefined)}>{HINTS[tab.kind][1]}</button>
      <span class="far">{tab.host.user}@{tab.host.address}</span>
      <span class="ok">4 ms</span>
      <span class="far end">CPU 6%</span><span class="far">Memory 37%</span>
    {/if}
  </footer>

  {#if demo.leader}
    <div class="leader" role="menu" aria-label="Leader">
      {#each LEADER as l (l.key)}
        <button type="button" role="menuitem" onclick={() => act(l.run)}><kbd>{l.key}</kbd>{l.label}</button>
      {/each}
    </div>
  {/if}
  {#if demo.palette}
    <Palette {demo} onclose={() => ((demo.palette = false), void focusTab())} />
  {/if}
</section>

<style>
  .window {
    container-type: inline-size;
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    border-radius: 14px;
    outline: none;
    background: var(--color-paper);
    color: var(--color-ink);
    font-size: 13px;
    line-height: 1.4;
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.09),
      0 0 0 1px rgb(0 0 0 / 0.4),
      0 34px 80px -20px rgb(0 0 0 / 0.8);
    text-align: left;
  }
  :global(html:not(.dark)) .window {
    box-shadow:
      0 0 0 1px rgb(0 0 0 / 0.1),
      0 50px 110px -40px rgb(0 0 0 / 0.45);
  }
  .window :global(button) {
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .window :global(kbd) {
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--color-hover);
    font: 11.5px var(--font-outlier);
    color: var(--color-ink-2);
  }
  .art {
    position: absolute;
    inset: 0 auto auto 0;
    width: 480px;
    height: 440px;
    opacity: 0.8;
    mask-image: linear-gradient(black, rgb(0 0 0 / 0.55) 55%, transparent), linear-gradient(to right, black 45%, transparent);
    mask-composite: intersect;
  }
  header,
  footer,
  .body {
    position: relative;
  }
  header {
    touch-action: none;
    user-select: none;
    display: flex;
    align-items: center;
    gap: 9px;
    height: 44px;
    padding: 0 14px 0 10px;
    flex: none;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 7px;
    flex: none;
  }
  .icon:hover,
  .hint:hover {
    background: var(--color-hover) !important;
  }
  .where {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    white-space: nowrap;
  }
  .kind {
    color: var(--color-ink-2);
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
    gap: 8px;
    width: min(330px, 34%);
    height: 30px;
    margin-left: auto;
    padding: 0 5px 0 11px;
    border-radius: 8px;
    background: var(--color-hover) !important;
    color: var(--color-muted) !important;
    white-space: nowrap;
    overflow: hidden;
  }
  .search span {
    flex: 1;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
  }
  .controls {
    display: flex;
    gap: 4px;
  }
  .version {
    margin-left: -3px;
    color: var(--color-ink-2);
    font: 11.5px var(--font-outlier);
  }

  .body {
    position: relative;
  }
  header {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 44px;
    padding: 0 14px 0 10px;
    flex: none;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 7px;
    flex: none;
  }
  .icon:hover,
  .hint:hover {
    background: var(--color-hover) !important;
  }
  .where {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    white-space: nowrap;
  }
  .kind {
    color: var(--color-ink-2);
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
    gap: 8px;
    width: min(330px, 34%);
    height: 30px;
    margin-left: auto;
    padding: 0 5px 0 11px;
    border-radius: 8px;
    background: var(--color-hover) !important;
    color: var(--color-muted) !important;
    white-space: nowrap;
    overflow: hidden;
  }
  .search span {
    flex: 1;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
  }
  .controls {
    display: flex;
    gap: 8px;
    margin-left: 8px;
  }

  .body {
    display: grid;
    grid-template-columns: 228px minmax(0, 1fr);
    flex: 1;
    min-height: 0;
    transition: grid-template-columns 320ms var(--ease);
  }
  .body.folded {
    grid-template-columns: 8px minmax(0, 1fr);
  }
  aside {
    overflow: hidden;
  }
  aside > div {
    width: 228px;
    height: 100%;
    padding: 0 8px;
    overflow: auto;
    scrollbar-width: none;
  }
  .folded aside {
    visibility: hidden;
  }
  .title,
  .folder {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    margin: 6px 0;
    padding: 0 10px;
    color: var(--color-ink-2) !important;
    font-size: 12px !important;
    font-weight: 500 !important;
  }
  .folder {
    height: 26px;
    margin: 10px 0 2px;
    padding-left: 7px;
  }
  .title span,
  .folder span {
    margin-left: auto;
    font-family: var(--font-outlier);
  }
  .folder :global(svg) {
    transition: transform 160ms;
  }
  .shut :global(svg) {
    transform: rotate(-90deg);
  }
  .filter {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 10px;
    border-radius: 8px;
    background: var(--color-hover);
    color: var(--color-ink-2);
  }
  .filter input {
    width: 100%;
    border: 0;
    outline: none;
    background: none;
    color: var(--color-ink);
    font: inherit;
  }
  .host {
    position: relative;
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border-radius: 8px;
    font-weight: 500 !important;
    text-align: left;
    transition: background 120ms;
  }
  .host small {
    margin-left: auto;
    color: var(--color-ink-2);
    opacity: 0.75;
    font: 11.5px var(--font-outlier);
  }
  .host:hover {
    background: var(--color-hover);
  }
  .host.here {
    background: rgb(255 255 255 / 0.13);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.1);
  }
  :global(html:not(.dark)) .host.here {
    background: rgb(255 255 255 / 0.6);
  }

  main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    margin-right: 8px;
    overflow: hidden;
    border-radius: 11px;
    background: color-mix(in oklab, var(--color-paper-3) 86%, transparent);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.1),
      0 0 0 1px rgb(0 0 0 / 0.2);
  }
  nav {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 42px;
    padding: 0 7px;
    overflow-x: auto;
    scrollbar-width: none;
    flex: none;
  }
  .tab {
    display: flex;
    align-items: center;
    height: 29px;
    padding-right: 5px;
    border-radius: 7px;
    color: var(--color-muted);
    white-space: nowrap;
    animation: tab 260ms var(--ease);
  }
  .tab button {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 100%;
    padding: 0 6px 0 10px;
  }
  .tab em {
    font-style: normal;
    opacity: 0.7;
  }
  .tab .close {
    height: 19px;
    padding: 0 3px;
    border-radius: 5px;
    opacity: 0.6;
  }
  .tab .close:hover {
    background: var(--color-hover);
    opacity: 1;
  }
  .tab.here {
    background: var(--color-hover);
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
    position: relative;
    flex: 1;
    min-height: 0;
  }
  .view > :global(*) {
    animation: view 320ms var(--ease);
  }
  @keyframes view {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
  .empty {
    display: grid;
    place-items: center;
    height: 100%;
    color: var(--color-muted);
  }

  footer {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 32px;
    padding: 0 14px;
    color: var(--color-ink-2);
    font-size: 12px;
    white-space: nowrap;
    flex: none;
  }
  .mode {
    padding: 2px 8px;
    border-radius: 5px;
    background: var(--color-accent-soft);
    color: var(--color-accent-text);
    font-weight: 600;
  }
  .hint {
    padding: 2px 6px;
    border-radius: 5px;
  }
  .far {
    font-family: var(--font-outlier);
  }
  .end {
    margin-left: auto;
  }
  .ok {
    color: var(--color-ok);
    font-family: var(--font-outlier);
  }

  .leader {
    position: absolute;
    right: 20px;
    bottom: 44px;
    display: grid;
    grid-template-columns: repeat(3, auto);
    gap: 2px 8px;
    padding: 10px;
    border-radius: 12px;
    background: var(--color-paper-2);
    box-shadow: var(--shadow-float);
    animation: view 160ms var(--ease);
  }
  .leader button {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 6px 9px;
    border-radius: 7px;
  }
  .leader button:hover {
    background: var(--color-hover);
  }

  @container (max-width: 620px) {
    .body,
    .body.folded {
      grid-template-columns: 0 minmax(0, 1fr);
    }
    aside {
      visibility: hidden;
    }
    main {
      margin-left: 8px;
    }
    .search {
      width: 34px;
      padding: 0 10px;
    }
    .search span,
    .search kbd,
    .far,
    .version,
    .controls,
    header > .icon {
      display: none;
    }
    .leader {
      left: 12px;
      right: 12px;
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
