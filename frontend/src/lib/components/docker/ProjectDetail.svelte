<script lang="ts">
  // The project picked on the left: what can be done to it, and its containers to pick from.
  import { tick } from "svelte";
  import Loader from "@lucide/svelte/icons/loader-circle";
  import type { DockerContainer, DockerUsage } from "$bindings/hui/services/index";
  import { humanSize } from "$lib/components/files/format";
  import { toneOf, type DockerGroup } from "$lib/docker";
  import { vimMotion, type Motion } from "$lib/keys.svelte";
  import type { DockerVerb } from "$lib/state/docker.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import ActionBar from "./ActionBar.svelte";
  import Marker from "./Marker.svelte";
  import { ALL, DOT, type Command } from "./commands";

  let {
    g,
    usage,
    busy,
    selected,
    onselect,
    onback,
    onfilter,
    onmenu,
    onrun,
    onproject,
  }: {
    g: DockerGroup;
    usage: Record<string, DockerUsage>;
    busy: Record<string, DockerVerb>;
    /** Id of the container whose logs are shown, or ALL. */
    selected: string | null;
    onselect: (id: string) => void;
    /** Moves the keyboard back to the projects. */
    onback: () => void;
    onfilter: () => void;
    onmenu: (c: DockerContainer, x: number, y: number) => void;
    onrun: (c: DockerContainer, cmd: Command) => void;
    onproject: (cmd: Command) => void;
  } = $props();

  const PILL = "relative flex h-8.5 max-w-full items-center gap-2 rounded-full px-3.5 text-[13px] transition-colors duration-(--dur-micro) select-none";
  const PICKED = "font-medium text-foreground";
  const UNPICKED = "text-ink-2 hover:bg-foreground/4 hover:text-foreground";

  let el = $state<HTMLDivElement | null>(null);
  let ring = $state(false);
  const vim = { g: false };

  // One container alone is all of them, and Compose only knows its own.
  const ids = $derived([...(g.name && g.total > 1 ? [ALL] : []), ...g.containers.map((c) => c.id)]);
  const current = $derived(g.containers.find((c) => c.id === selected));
  const hasFile = $derived(g.configFiles.length > 0);
  const memory = $derived(g.containers.reduce((n, c) => n + (usage[c.id]?.memUsed ?? 0), 0));
  const summary = $derived(
    [
      g.running === 0 ? "Not running" : g.running < g.total ? `${g.running} of ${g.total} containers running` : g.total === 1 ? "1 container" : `${g.total} containers`,
      memory > 0 ? humanSize(memory) : "",
    ]
      .filter(Boolean)
      .join(", "),
  );
  const actions = $derived.by(() => {
    if (!g.name) return [];
    const compose = (label: string, kind: "update" | "restart" | "stop" | "up") => ({ label, run: () => onproject({ op: "compose", kind }) });
    return [
      ...(hasFile ? [{ label: "Compose file", title: g.configFiles[0], run: () => onproject({ op: "edit" }) }, compose("Update", "update")] : []),
      ...(g.running > 0 ? [compose("Restart all", "restart"), compose("Stop all", "stop")] : hasFile ? [compose("Start all", "up")] : []),
    ];
  });

  export function focus(): void {
    el?.focus();
  }

  async function go(i: number): Promise<void> {
    const id = ids[Math.max(0, Math.min(ids.length - 1, i))];
    if (!id) return;
    onselect(id);
    await tick();
    el?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }

  function move(m: Motion): void {
    const at = ids.indexOf(selected ?? "");
    if (m === "down") void go(at + 1);
    else if (m === "up") void go(at - 1);
    else if (m === "first") void go(0);
    else if (m === "last") void go(ids.length - 1);
    else if (m === "in") void go(at + 1);
    else if (m === "out") void (at > 0 ? go(at - 1) : onback());
  }

  const KEYS: Record<string, Motion> = { ArrowDown: "down", ArrowUp: "up", Home: "first", End: "last", ArrowLeft: "out", ArrowRight: "in" };

  function onkeydown(e: KeyboardEvent): void {
    const m = (settings.vimMode && vimMotion(e, vim)) || (!e.ctrlKey && !e.altKey && !e.metaKey && KEYS[e.key]);
    if (m) move(m);
    else if (e.ctrlKey || e.altKey || e.metaKey) return;
    else if (e.key === "/") onfilter();
    else if (e.key === "Escape") onback();
    else if (e.key === "Enter" && current) onrun(current, { op: "logs" });
    else if (e.key === "Enter" && selected === ALL) onproject({ op: "compose", kind: "logs" });
    else if (e.key === "s" && current?.state === "running") onrun(current, { op: "shell" });
    else return;
    ring = true;
    e.preventDefault();
  }
</script>

<header class="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 px-5 pt-4">
  <div class="min-w-0 flex-1 basis-40">
    <h2 class="truncate text-lg leading-6 font-semibold tracking-[-0.01em]" title={g.name || undefined}>{g.name || "Other containers"}</h2>
    <p class="truncate text-[13px] text-muted-foreground tabular-nums">{summary}</p>
  </div>
  {#if actions.length}<ActionBar {actions} />{/if}
</header>

<div class="max-h-[30%] shrink-0 overflow-auto px-5 pt-4 pb-3">
  <div
    bind:this={el}
    role="listbox"
    tabindex="0"
    data-docker-list
    aria-orientation="horizontal"
    aria-label="Containers of {g.name || 'no project'}"
    class="relative -mx-1 flex flex-wrap gap-1 outline-none!"
    {onkeydown}
    onfocus={() => (ring = !!el?.matches(":focus-visible"))}
    onblur={() => (ring = false)}
    onpointerdown={() => (ring = false)}
  >
    <!-- Another project is another list: the highlight starts over instead of crossing over. -->
    {#key g.name}<Marker list={el} picked={selected ?? ""} layout={[g, usage, busy]} {ring} />{/key}
    {#if ids[0] === ALL}
      <!-- svelte-ignore a11y_click_events_have_key_events (the list has the keyboard) -->
      <div
        role="option"
        tabindex="-1"
        aria-selected={selected === ALL}
        class={[PILL, selected === ALL ? PICKED : UNPICKED]}
        title="The logs of all containers together"
        onclick={() => {
          onselect(ALL);
          el?.focus();
        }}
      >
        All
      </div>
    {/if}
    {#each g.containers as c (c.id)}
      {@const active = c.id === selected}
      {@const used = c.state === "running" ? usage[c.id] : undefined}
      <!-- svelte-ignore a11y_click_events_have_key_events (the list has the keyboard) -->
      <div
        role="option"
        tabindex="-1"
        aria-selected={active}
        data-container={c.name}
        title={c.image}
        class={[PILL, active ? PICKED : UNPICKED]}
        onclick={() => {
          onselect(c.id);
          el?.focus();
        }}
        ondblclick={() => onrun(c, { op: "logs" })}
        oncontextmenu={(e) => {
          e.preventDefault();
          onselect(c.id);
          onmenu(c, e.clientX, e.clientY);
        }}
      >
        {#if busy[c.id]}
          <Loader class="-mx-0.5 size-3 shrink-0 animate-spin text-signal-text" aria-hidden="true" />
        {:else}
          <span class={["size-2 shrink-0 rounded-full transition-colors duration-(--dur-long)", DOT[toneOf(c)]]} aria-hidden="true"></span>
        {/if}
        <span class="truncate">{c.service || c.name}</span>
        {#if used}<span class="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{humanSize(used.memUsed)}</span>{/if}
      </div>
    {/each}
  </div>
</div>
