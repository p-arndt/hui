<script lang="ts">
  // The left side of the Docker tab: every project on one line, what needs a look first.
  import { tick } from "svelte";
  import { groupTone, sections, type DockerGroup } from "$lib/docker";
  import type { DockerUsage } from "$bindings/hui/services/index";
  import { humanSize } from "$lib/components/files/format";
  import { vimMotion, type Motion } from "$lib/keys.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import Marker from "./Marker.svelte";
  import { DOT } from "./commands";

  let {
    groups,
    usage,
    selected,
    alias,
    onselect,
    onenter,
    onfilter,
    onmenu,
  }: {
    groups: DockerGroup[];
    usage: Record<string, DockerUsage>;
    selected: string | null;
    alias: string;
    onselect: (name: string) => void;
    /** Moves the keyboard on to the project's containers. */
    onenter: () => void;
    onfilter: () => void;
    onmenu: (g: DockerGroup, x: number, y: number) => void;
  } = $props();

  let el = $state<HTMLDivElement | null>(null);
  let ring = $state(false);
  const vim = { g: false };

  const parts = $derived(sections(groups));
  const order = $derived(parts.flatMap((s) => s.groups));

  function memory(g: DockerGroup): string {
    const sum = g.containers.reduce((n, c) => n + (usage[c.id]?.memUsed ?? 0), 0);
    return sum > 0 ? humanSize(sum) : "";
  }

  export function focus(): void {
    el?.focus();
  }

  async function go(i: number): Promise<void> {
    const g = order[Math.max(0, Math.min(order.length - 1, i))];
    if (!g) return;
    onselect(g.name);
    await tick();
    el?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }

  function move(m: Motion): void {
    const at = order.findIndex((g) => g.name === selected);
    if (m === "down") void go(at + 1);
    else if (m === "up") void go(at - 1);
    else if (m === "halfDown") void go(at + 8);
    else if (m === "halfUp") void go(at - 8);
    else if (m === "first") void go(0);
    else if (m === "last") void go(order.length - 1);
    else if (m === "in") onenter();
  }

  const KEYS: Record<string, Motion> = { ArrowDown: "down", ArrowUp: "up", Home: "first", End: "last", ArrowRight: "in", Enter: "in" };

  function onkeydown(e: KeyboardEvent): void {
    const m = (settings.vimMode && vimMotion(e, vim)) || (!e.ctrlKey && !e.altKey && !e.metaKey && KEYS[e.key]);
    if (m) move(m);
    else if (e.key === "/") onfilter();
    else return;
    ring = true;
    e.preventDefault();
  }
</script>

<div
  bind:this={el}
  role="listbox"
  tabindex="0"
  data-docker-list
  aria-label="Projects on {alias}"
  class="relative min-h-0 flex-1 overflow-auto px-2 pb-3 outline-none!"
  {onkeydown}
  onfocus={() => (ring = !!el?.matches(":focus-visible"))}
  onblur={() => (ring = false)}
  onpointerdown={() => (ring = false)}
>
  <Marker list={el} picked={selected ?? ""} layout={parts} {ring} />
  {#each parts as part (part.title)}
    <!-- One section alone needs no name. -->
    {#if parts.length > 1}
      <p class={["px-3.5 pt-4 pb-1.5 text-xs font-medium first-of-type:pt-1", part.title === "Needs attention" ? "text-bad" : "text-muted-foreground"]}>{part.title}</p>
    {/if}
    {#each part.groups as g (g.name)}
      {@const active = g.name === selected}
      {@const tone = groupTone(g)}
      <div
        role="option"
        tabindex="-1"
        aria-selected={active}
        class={[
          "relative flex h-8.5 items-center gap-2 rounded-full px-3.5 text-[13px] transition-colors duration-(--dur-micro) select-none",
          active ? "font-medium text-foreground" : "text-ink-2 hover:bg-foreground/4 hover:text-foreground",
        ]}
        onmousedown={() => onselect(g.name)}
        oncontextmenu={(e) => {
          if (!g.name) return;
          e.preventDefault();
          onselect(g.name);
          onmenu(g, e.clientX, e.clientY);
        }}
      >
        <span class="min-w-0 truncate" title={g.name || undefined}>{g.name || "Other containers"}</span>
        <!-- Running is the normal case and says nothing; only the rest gets a mark. -->
        {#if tone === "bad" || tone === "warn"}
          <span class={["size-1.5 shrink-0 rounded-full", DOT[tone]]} aria-hidden="true"></span>
        {/if}
        <span class="ml-auto shrink-0 pl-2 text-xs font-normal text-muted-foreground tabular-nums">
          {g.running > 0 && g.running < g.total ? `${g.running} of ${g.total} up` : memory(g)}
        </span>
      </div>
    {/each}
  {/each}
</div>
