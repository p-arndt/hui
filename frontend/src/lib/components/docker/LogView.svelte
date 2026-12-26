<script lang="ts">
  // The lines of a running logs command, coloured. Follows the end until someone scrolls up.
  import { onMount, tick } from "svelte";
  import { fade } from "svelte/transition";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import { SessionService } from "$bindings/hui/services/index";
  import { Button } from "$lib/components/ui/button";
  import { b64ToBytes, onShellData, onShellExit } from "$lib/events";
  import { settings } from "$lib/state/settings.svelte";
  import { inOrder, LogReader, MAX_LINES, MAX_WHILE_READING, type Level, type LogLine, type Part } from "$lib/logs";

  let { id, label, name, query, services, onexit }: {
    /** The session the command runs in. */
    id: string;
    label: string;
    name: string;
    query: string;
    /** Set for the logs of a whole project: its services, each with a colour of its own. */
    services?: string[];
    onexit: () => void;
  } = $props();

  const PART: Record<Part, string> = {
    time: "text-muted-foreground",
    level: "",
    dim: "text-muted-foreground",
    key: "text-(--syntax-property)",
    string: "text-(--syntax-string)",
    method: "text-foreground font-medium",
    ok: "text-ok",
    redirect: "text-cool",
    warn: "text-warn",
    bad: "text-bad",
  };
  const LEVEL: Record<Level, string> = { error: "text-bad", warn: "text-warn", info: "text-cool", debug: "text-muted-foreground" };
  const ROW: Partial<Record<Level, string>> = { error: "bg-bad/8" };
  const SOURCES = ["text-cool", "text-(--syntax-property)", "text-(--syntax-number)", "text-(--syntax-string)", "text-signal-text", "text-(--syntax-type)"];
  const sourceTone = (s: string) => SOURCES[Math.max(0, services?.indexOf(s) ?? 0) % SOURCES.length];
  const sourceWidth = $derived(Math.max(0, ...(services ?? []).map((s) => s.length)));
  /** Without a line for this long, the empty view says so instead of looking broken. */
  const QUIET_MS = 900;

  let el = $state<HTMLDivElement | null>(null);
  let lines = $state.raw<LogLine[]>([]);
  let following = $state(true);
  let quiet = $state(false);
  /** Why the command ended, when it did not end well. */
  let failure = $state("");

  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return q ? lines.filter((l) => `${l.source ?? ""} ${l.text}`.toLowerCase().includes(q)) : lines;
  });

  function toEnd(): void {
    following = true;
    if (el) el.scrollTop = el.scrollHeight;
  }

  /** Remembers the line at the top of the view; the returned function puts it back there. */
  function hold(): () => void {
    const box = el;
    if (!box) return () => {};
    const edge = box.getBoundingClientRect().top;
    let [from, to] = [0, box.children.length - 1];
    while (from < to) {
      const mid = (from + to) >> 1;
      if (box.children[mid].getBoundingClientRect().bottom <= edge) from = mid + 1;
      else to = mid;
    }
    const line = box.children[from];
    const top = line?.getBoundingClientRect().top;
    return () => {
      if (line?.isConnected) box.scrollTop += line.getBoundingClientRect().top - top;
    };
  }

  // A new set of lines, or a filter, keeps the end in view while it is followed.
  $effect(() => {
    void shown;
    void settings.wrapLogs;
    if (following) void tick().then(() => following && toEnd());
  });

  onMount(() => {
    const merged = services !== undefined;
    const reader = new LogReader(merged);
    const decoder = new TextDecoder();
    // The first read brings a thousand lines in many pieces: drawn once a frame, not once each.
    let waiting: LogLine[] = [];
    let frame = 0;
    const hush = setTimeout(() => (quiet = true), QUIET_MS);
    const flush = () => {
      frame = 0;
      const all = [...lines, ...waiting];
      const back = following ? null : hold();
      lines = (merged ? inOrder(all) : all).slice(following ? -MAX_LINES : -MAX_WHILE_READING);
      waiting = [];
      if (back) void tick().then(back);
    };
    const take = (more: LogLine[]) => {
      if (!more.length) return;
      waiting.push(...more);
      frame ||= requestAnimationFrame(flush);
    };
    const offData = onShellData((e) => e.id === id && take(reader.push(decoder.decode(b64ToBytes(e.data), { stream: true }))));
    const offExit = onShellExit((e) => {
      if (e.id !== id) return;
      take(reader.end());
      failure = e.error;
      onexit();
    });
    // The output waits for the first size (see Terminal); a log has no width, so none is wrapped.
    SessionService.Resize(id, 500, 50).catch(() => {});
    const resized = new ResizeObserver(() => following && toEnd());
    if (el) resized.observe(el);
    return () => {
      offData();
      offExit();
      clearTimeout(hush);
      cancelAnimationFrame(frame);
      resized.disconnect();
    };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (scrolls with the keyboard) -->
<div
  bind:this={el}
  role="log"
  aria-label={label}
  aria-live="off"
  tabindex="0"
  class="measured h-full overflow-auto pt-2 pb-3 text-[12px] leading-[1.7] text-ink-2 [overflow-anchor:none] outline-none! select-text [mask-image:linear-gradient(to_bottom,transparent,black_12px)]"
  onscroll={() => el && (following = el.scrollHeight - el.scrollTop - el.clientHeight < 24)}
>
  {#each shown as l (l.id)}
    <!-- Wrapped lines hang under the text, so each entry still starts at the edge. -->
    <div class={[settings.wrapLogs ? "pr-4 pl-[calc(1rem+2ch)] -indent-[2ch] wrap-anywhere whitespace-pre-wrap" : "w-max min-w-full px-4 whitespace-pre", l.level && ROW[l.level]]}
      >{#if l.source}<span class={sourceTone(l.source)}>{l.source.padEnd(sourceWidth + 2)}</span>{/if}{#each l.spans as s, i (i)}<span class={s.part === "level" && l.level ? LEVEL[l.level] : s.part && PART[s.part]}>{s.text}</span>{:else}&nbsp;{/each}</div>
  {/each}
</div>

{#if query.trim() && lines.length && !shown.length}
  <p class="absolute inset-x-0 top-1/3 text-center text-[13px] text-muted-foreground">No line has “{query.trim()}”</p>
{:else if failure && !lines.length}
  <p class="measured px-4 py-2 text-xs wrap-anywhere text-bad">Could not read the logs: {failure}</p>
{:else if quiet && !lines.length}
  <p class="absolute inset-x-0 top-1/3 text-center text-[13px] text-muted-foreground" in:fade={{ duration: 180 }}>{name} has not logged anything yet</p>
{/if}
{#if !following}
  <Button size="xs" variant="secondary" class="popover-surface absolute bottom-3 left-1/2 h-7 -translate-x-1/2 rounded-full px-3 active:translate-y-0!" onclick={toEnd}><ArrowDown /> Latest</Button>
{/if}
