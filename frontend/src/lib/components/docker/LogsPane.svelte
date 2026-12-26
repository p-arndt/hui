<script lang="ts">
  // The container picked above: its ports, what can be done to it, and its logs, live; or the logs
  // of all containers of the project together. The command
  // runs on the server as long as this is on screen; picking another container ends it and starts
  // that one's.
  import { untrack } from "svelte";
  import { fade } from "svelte/transition";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Search from "@lucide/svelte/icons/search";
  import { SessionService, type DockerContainer, type DockerUsage } from "$bindings/hui/services/index";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { canOpen, cpuText, isUp, portLabel, shownPorts, statusText, toneOf, type DockerGroup } from "$lib/docker";
  import type { DockerVerb } from "$lib/state/docker.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import { errMsg } from "$lib/utils";
  import ActionBar from "./ActionBar.svelte";
  import LogView from "./LogView.svelte";
  import { VERB_BUSY, type Command } from "./commands";

  let { alias, g, c, used, now, live, busy, onrun }: {
    alias: string;
    g: DockerGroup;
    /** Null for the whole project. */
    c: DockerContainer | null;
    used: DockerUsage | undefined;
    /** The server's clock, for the age of a status. */
    now: number;
    /** The tab is on screen and the host connected. */
    live: boolean;
    /** What of it is under way. */
    busy: DockerVerb | undefined;
    onrun: (cmd: Command) => void;
  } = $props();

  /** Going through the list with the arrow keys should not start a command for every row. */
  const SETTLE_MS = 180;

  let session = $state<string | null>(null);
  let ended = $state(false);
  let error = $state<string | null>(null);
  let round = $state(0);
  let query = $state("");

  const running = $derived(c?.state === "running");
  const ports = $derived(c ? shownPorts(c) : []);
  const tone = $derived(c ? toneOf(c) : "ok");
  const status = $derived(c ? statusText(c, now) + (c.health && c.health !== "healthy" ? `, ${c.health}` : "") : "");
  const label = $derived(c ? c.service || c.name : g.name);
  const services = $derived(c ? undefined : g.containers.map((x) => x.service || x.name));
  const actions = $derived.by(() => {
    const again = session && ended ? [{ label: "Read again", run: () => round++ }] : [];
    if (!c) return again;
    const verb = (label: string, v: DockerVerb) => ({ label, run: () => onrun({ op: "verb", verb: v }) });
    if (!isUp(c)) return [verb("Start", "start")];
    return [
      ...again,
      ...(running ? [{ label: "Shell", run: () => onrun({ op: "shell" }) }] : []),
      verb("Restart", "restart"),
      verb("Stop", "stop"),
    ];
  });
  const startOf = (x: DockerContainer) => `${x.name} ${x.state === "running" ? x.startedAt : "-"}`;
  // A restarted container writes to the same logs, but docker stops following when it stops. Compose goes
  // on by itself as long as one container of the project runs.
  const source = $derived(c ? startOf(c) : g.containers.map((x) => x.name).join("\n"));
  const starts = $derived(c ? "" : g.containers.map(startOf).join("\n"));

  $effect(() => {
    void source;
    void round;
    if (!live) return;
    const [project, name] = untrack(() => [g, c?.name]);
    let gone = false;
    let id: string | null = null;
    const close = (s: string) => void SessionService.CloseShell(s).catch(() => {});
    const timer = setTimeout(async () => {
      try {
        const command = await (name === undefined
          ? SessionService.DockerComposeCommand(alias, "feed", { name: project.name, workingDir: project.dir, configFiles: project.configFiles, envFiles: project.envFiles })
          : SessionService.DockerCommand(alias, "logs", name));
        if (gone) return;
        const opened = await SessionService.OpenCommand(alias, command, 500, 50);
        if (gone) return close(opened);
        session = id = opened;
      } catch (e) {
        if (!gone) error = errMsg(e);
      }
    }, SETTLE_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
      if (id && !untrack(() => ended)) close(id);
      session = null;
      error = null;
      ended = false;
    };
  });

  // Everything had stopped, which ended the command, and something runs again.
  $effect(() => {
    void starts;
    untrack(() => {
      if (!c && ended && g.running > 0) round++;
    });
  });
</script>

<section
  class="@container mx-3 mb-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[24px] bg-white/45 dark:bg-black/25"
  aria-label="Logs of {c?.name ?? g.name}"
>
  <!-- The bars are 32px pills 8px from the edge, so the panel's 24px corner runs parallel to theirs. -->
  <div class="flex shrink-0 flex-wrap items-start gap-2 p-2 pl-4">
    <div class="flex min-h-8 min-w-0 flex-1 basis-52 flex-wrap items-center gap-x-3 text-xs leading-5 text-muted-foreground tabular-nums" data-ports>
      {#if c}
        <p class="max-w-full truncate text-[13px] text-ink-2" title={c.image}>{c.image.split("/").at(-1)}</p>
        <span class={tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : ""}>{busy ? VERB_BUSY[busy] : status}</span>
        {#if running && used}<span title="100 % is one core">{cpuText(used.cpu)} CPU</span>{/if}
        {#each ports as p (`${p.hostPort}/${p.protocol}`)}
          {#if canOpen(p) && running}
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-sm text-signal-text underline-offset-4 hover:underline"
              aria-label="Open port {p.hostPort} in the browser"
              title="Open {portLabel(p)} in the browser, through a tunnel"
              onclick={() => onrun({ op: "port", port: p })}>:{p.hostPort}<ArrowUpRight class="-ml-0.5 size-3" /></button
            >
          {:else}
            <span title={portLabel(p)}>:{p.hostPort}</span>
          {/if}
        {/each}
      {:else}
        <p class="truncate text-[13px] text-ink-2">Logs of all containers</p>
      {/if}
    </div>
    <div class="flex max-w-full flex-wrap gap-2">
      <!-- Built like the ActionBar next to it: same fill, height and corners. -->
      <div class="flex shrink-0 items-center rounded-full bg-foreground/5 p-0.5">
        <div class="relative hidden @[560px]:block">
          <Search class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            bind:value={query}
            placeholder="Search logs"
            aria-label="Search the logs"
            class="h-7 w-36 rounded-full bg-transparent! pl-8.5"
            onkeydown={(e) => e.key === "Escape" && (query = "")}
          />
        </div>
        <Button
          size="sm"
          variant="ghost"
          class="rounded-full px-3 text-[13px] text-ink-2 shadow-none! aria-pressed:bg-foreground/8"
          aria-pressed={settings.wrapLogs}
          title={settings.wrapLogs ? "Long lines wrap. Click to scroll sideways instead." : "Long lines scroll sideways. Click to wrap them."}
          onclick={() => settings.set({ wrapLogs: !settings.wrapLogs })}>Wrap</Button
        >
      </div>
      {#if actions.length}<ActionBar {actions} disabled={!!busy} />{/if}
    </div>
  </div>
  <div class="relative min-h-0 flex-1">
    {#if error}
      <p class="measured px-4 py-2 text-xs wrap-anywhere text-bad">{error}</p>
    {:else if session}
      {#key session}
        <div class="absolute inset-0" in:fade={{ duration: 180 }}>
          <LogView id={session} label="Logs of {c?.name ?? g.name}" name={label} {services} {query} onexit={() => (ended = true)} />
        </div>
      {/key}
    {/if}
  </div>
</section>
