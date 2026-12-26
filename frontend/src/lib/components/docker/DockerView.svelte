<script lang="ts">
  // The Docker tab: a host's projects on the left, the picked one with its containers on the right,
  // and the live logs of the picked container under it.
  import { untrack } from "svelte";
  import Search from "@lucide/svelte/icons/search";
  import type { DockerContainer } from "$bindings/hui/services/index";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import * as Resizable from "$lib/components/ui/resizable";
  import { Skeleton } from "$lib/components/ui/skeleton";
  import ConfirmDialog from "$lib/components/common/ConfirmDialog.svelte";
  import { groupContainers, sections, toneOf } from "$lib/docker";
  import { DockerHost } from "$lib/state/docker.svelte";
  import { ws, type Tab } from "$lib/state/workspace.svelte";
  import DockerMenu from "./DockerMenu.svelte";
  import LogsPane from "./LogsPane.svelte";
  import ProjectDetail from "./ProjectDetail.svelte";
  import ProjectList from "./ProjectList.svelte";
  import { ALL, asksFirst, askText, type Command, type Target } from "./commands";

  let { tab, active }: { tab: Tab; active: boolean } = $props();

  // One host per tab; the alias never changes.
  const docker = new DockerHost(untrack(() => tab.alias));
  const alias = docker.alias;

  let visible = $state(document.visibilityState === "visible");
  $effect(() => {
    if (!active || !visible) return;
    return untrack(() => docker.watch());
  });

  const view = $derived(docker.view);
  const all = $derived(view?.containers ?? []);

  let query = $state("");
  const groups = $derived(groupContainers(all, query));

  let pickedProject = $state<string | null>(null);
  /** The container picked in each project, so coming back to one finds it again. By name: an update makes a new id. */
  let picked = $state<Record<string, string>>({});

  // What is picked can be filtered out or gone; then the first project worth a look stands in.
  const project = $derived(groups.find((g) => g.name === pickedProject) ?? sections(groups)[0]?.groups[0]);
  const container = $derived.by(() => {
    const list = project?.containers ?? [];
    return list.find((c) => c.name === picked[project?.name ?? ""]) ?? list.find((c) => toneOf(c) === "bad") ?? list[0];
  });

  /** The project with the containers the filter hides, whose logs are still part of All. */
  const unfiltered = $derived(groupContainers(all, "").find((g) => g.name === project?.name) ?? project);

  const whole = $derived(!!project?.name && project.total > 1 && picked[project.name] === ALL);

  function pickContainer(id: string): void {
    if (id === ALL && project) picked = { ...picked, [project.name]: ALL };
    const c = all.find((x) => x.id === id);
    if (c) picked = { ...picked, [c.project]: c.name };
  }

  let root = $state<HTMLDivElement | null>(null);
  let filter = $state<HTMLInputElement | null>(null);
  let list = $state<ReturnType<typeof ProjectList> | null>(null);
  let detail = $state<ReturnType<typeof ProjectDetail> | null>(null);

  // The keyboard starts in the list, once it is there; not when it is already somewhere in the tab.
  $effect(() => {
    if (!active || !list) return;
    const l = list;
    requestAnimationFrame(() => {
      if (!root?.contains(document.activeElement)) l.focus();
    });
  });

  function onfilterkey(e: KeyboardEvent): void {
    if (e.key === "Escape") query = "";
    else if (e.key !== "ArrowDown" && e.key !== "Enter") return;
    e.preventDefault();
    list?.focus();
  }

  // The menu opens at a point in the tab; its trigger is placed there (see DockerMenu).
  let menu = $state<{ open: boolean; target: Target | null; x: number; y: number }>({ open: false, target: null, x: 0, y: 0 });
  function openMenu(target: Target, x: number, y: number): void {
    const box = root?.getBoundingClientRect();
    menu = { open: true, target, x: x - (box?.left ?? 0), y: y - (box?.top ?? 0) };
  }

  /** The command waiting for a yes. The row shows the rest: a stop can take docker ten seconds. */
  let pending = $state<{ target: Target; cmd: Command } | null>(null);
  const ask = $derived(pending ? askText(pending.target, pending.cmd, alias) : null);

  function run(target: Target, cmd: Command): void {
    if (asksFirst(cmd)) pending = { target, cmd };
    else execute(target, cmd);
  }

  function confirm(): void {
    const p = pending;
    pending = null;
    if (p) execute(p.target, p.cmd);
  }

  function execute(t: Target, cmd: Command): void {
    if (cmd.op === "edit") void docker.editCompose(t.g);
    else if (cmd.op === "compose") void docker.compose(t.g, cmd.kind);
    else if (t.kind === "project") return;
    else if (cmd.op === "logs") void docker.openLogs(t.c);
    else if (cmd.op === "shell") void docker.openShell(t.c);
    else if (cmd.op === "port") void docker.openPort(t.c, cmd.port);
    else void docker.act(t.c, cmd.verb);
  }

  const targetOf = (c: DockerContainer): Target => ({ kind: "container", c, g: project! });
</script>

<svelte:document onvisibilitychange={() => (visible = document.visibilityState === "visible")} />

{#snippet note(title: string, message: string, hint = "")}
  <div class="grid h-full place-items-center p-8" data-docker-list tabindex="-1">
    <div class="max-w-md text-center">
      <p class="text-sm font-medium">{title}</p>
      {#if hint}<p class="mt-1.5 text-xs text-muted-foreground">{hint}</p>{/if}
      {#if message}<p class="measured mt-2 text-[11.5px] wrap-break-word text-muted-foreground">{message}</p>{/if}
      <Button size="sm" variant="secondary" class="mt-4" disabled={docker.refreshing} onclick={() => void docker.refresh()}>Try again</Button>
    </div>
  </div>
{/snippet}

<div bind:this={root} class="relative h-full min-h-0">
  {#if !view && docker.error}
    {@render note(`Can't read Docker on ${alias}`, docker.error)}
  {:else if view?.state === "missing"}
    {@render note(`Docker is not installed on ${alias}`, "")}
  {:else if view?.state === "denied"}
    {@render note(`Your account may not use Docker on ${alias}`, view.message, "Add it to the docker group, or allow sudo docker without a password.")}
  {:else if view?.state === "down"}
    {@render note(`Docker is not running on ${alias}`, view.message)}
  {:else if view && all.length === 0}
    {@render note(`No containers on ${alias}`, "")}
  {:else}
    <Resizable.PaneGroup direction="horizontal" class="h-full">
      <Resizable.Pane defaultSize={28} minSize={18} maxSize={50} class="flex min-w-0 flex-col">
        <div class="relative shrink-0 px-3 pt-3 pb-2">
          <Search class="pointer-events-none absolute top-1/2 left-6 size-3.5 -translate-y-1/2 translate-y-[-5px] text-muted-foreground" aria-hidden="true" />
          <Input
            bind:ref={filter}
            bind:value={query}
            placeholder={view ? `Filter ${all.length} containers` : "Filter containers"}
            aria-label="Filter projects and containers"
            class="h-8.5 rounded-full pl-9"
            onkeydown={onfilterkey}
          />
        </div>
        {#if docker.error}
          <p class="mx-3 my-1 text-[11px] text-bad" role="status">{docker.error}</p>
        {/if}
        {#if !view}
          <div class="space-y-3 px-3 pt-2" aria-hidden="true" data-docker-list tabindex="-1">
            {#each [70, 55, 80, 45, 62, 50] as w, i (i)}<Skeleton class="h-3.5" style="width: {w}%" />{/each}
          </div>
        {:else if project}
          <ProjectList
            bind:this={list}
            {groups}
            {alias}
            usage={docker.usage}
            selected={project.name}
            onselect={(name) => (pickedProject = name)}
            onenter={() => detail?.focus()}
            onfilter={() => filter?.focus()}
            onmenu={(g, x, y) => openMenu({ kind: "project", g }, x, y)}
          />
        {:else}
          <p class="px-4 py-6 text-center text-xs text-muted-foreground">Nothing matches “{query}”</p>
        {/if}
      </Resizable.Pane>

      <Resizable.Handle class="bg-foreground/6" />

      <Resizable.Pane defaultSize={72} class="flex min-w-0 flex-col">
        {#if project && unfiltered && container}
          <ProjectDetail
            bind:this={detail}
            g={project}
            usage={docker.usage}
            busy={docker.busy}
            selected={whole ? ALL : container.id}
            onselect={pickContainer}
            onback={() => list?.focus()}
            onfilter={() => filter?.focus()}
            onmenu={(c, x, y) => openMenu(targetOf(c), x, y)}
            onrun={(c, cmd) => run(targetOf(c), cmd)}
            onproject={(cmd) => run({ kind: "project", g: project }, cmd)}
          />
          <LogsPane
            {alias}
            g={unfiltered}
            c={whole ? null : container}
            live={active && visible && ws.statuses[alias] === "connected"}
            busy={docker.busy[container.id]}
            used={docker.usage[container.id]}
            now={view?.now ?? 0}
            onrun={(cmd) => run(targetOf(container), cmd)}
          />
        {/if}
      </Resizable.Pane>
    </Resizable.PaneGroup>
  {/if}

  <DockerMenu
    target={menu.target}
    x={menu.x}
    y={menu.y}
    bind:open={menu.open}
    busy={menu.target?.kind === "container" && !!docker.busy[menu.target.c.id]}
    onrun={(cmd) => menu.target && run(menu.target, cmd)}
    onclose={() => (menu.target?.kind === "container" ? detail : list)?.focus()}
  />
</div>

<ConfirmDialog
  open={pending !== null}
  title={ask?.title ?? ""}
  confirmLabel={ask?.confirm}
  onconfirm={confirm}
  oncancel={() => (pending = null)}
>
  {ask?.body ?? ""}
</ConfirmDialog>
