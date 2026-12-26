<script lang="ts">
	// The status bar's CPU and memory of the host in front, with the rest on hover or click.
	import { untrack } from "svelte";
	import * as Popover from "$lib/components/ui/popover";
	import { Progress } from "$lib/components/ui/progress";
	import { humanSize } from "$lib/components/files/format";
	import { levelOf, loadLevel, percentOf, uptimeText, type Level } from "$lib/pulse";
	import { pulses } from "$lib/state/pulse.svelte";

	let { alias }: { alias: string } = $props();

	const TEXT: Record<Level, string> = { ok: "text-ok", warn: "text-warn", bad: "text-bad" };
	const BAR: Record<Level, string> = {
		ok: "**:data-[slot=progress-indicator]:bg-ok",
		warn: "**:data-[slot=progress-indicator]:bg-warn",
		bad: "**:data-[slot=progress-indicator]:bg-bad",
	};

	let visible = $state(document.visibilityState === "visible");

	$effect(() => {
		const host = alias;
		if (visible) return untrack(() => pulses.watch(host));
	});

	const p = $derived(pulses.byHost[alias]);
	const memory = $derived(p ? percentOf(p.memUsed, p.memTotal) : 0);
	const percent = (n: number) => (n < 0 ? "–" : `${Math.round(n)}%`);
</script>

<svelte:document onvisibilitychange={() => (visible = document.visibilityState === "visible")} />

{#snippet figure(label: string, value: number, level: Level)}
	<!-- Room for "100%", so the bar stands still while the figures change. -->
	<span class="inline-flex items-center gap-1">
		{label}<span class="measured inline-block w-[4ch] text-right {value < 0 ? '' : TEXT[level]}">{percent(value)}</span>
	</span>
{/snippet}

{#snippet row(label: string, value: string, level: Level, share?: number)}
	<div class="flex flex-col gap-1.5">
		<div class="flex items-baseline justify-between gap-3">
			<dt class="text-muted-foreground">{label}</dt>
			<dd class="measured text-[11.5px] {level === 'ok' ? 'text-ink' : TEXT[level]}">{value}</dd>
		</div>
		{#if share !== undefined}
			<Progress value={share} class={BAR[level]} aria-label={label} />
		{/if}
	</div>
{/snippet}

{#if p}
	<span class="shrink-0 text-muted-foreground/50" aria-hidden="true">·</span>
	<Popover.Root>
		<!-- The press leaves the focus where it is: a look at the load must not take the keys from the shell. -->
		<Popover.Trigger
			openOnHover
			openDelay={350}
			closeDelay={150}
			onmousedown={(e) => e.preventDefault()}
			aria-label="{alias}: CPU {percent(p.cpu)}, memory {percent(memory)}"
			class="-mx-1.5 inline-flex h-5 shrink-0 items-center gap-2 rounded-(--radius-chip) px-1.5 transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:bg-foreground/6 focus-visible:bg-foreground/6 focus-visible:outline-none aria-expanded:bg-foreground/6"
		>
			{@render figure("CPU", p.cpu, levelOf("cpu", p.cpu))}
			{@render figure("Mem", memory, levelOf("memory", memory))}
		</Popover.Trigger>
		<Popover.Content
			side="top"
			align="start"
			sideOffset={8}
			collisionPadding={8}
			class="w-64 p-3.5"
			trapFocus={false}
			onOpenAutoFocus={(e) => e.preventDefault()}
			onCloseAutoFocus={(e) => e.preventDefault()}
			aria-label="Load of {alias}"
		>
			<h2 class="mb-3 truncate text-[13px] font-medium text-ink">{alias}</h2>
			<dl class="flex flex-col gap-3 text-xs">
				{@render row("CPU", p.cpu < 0 ? "–" : `${percent(p.cpu)}${p.cores ? ` of ${p.cores} ${p.cores === 1 ? "core" : "cores"}` : ""}`, levelOf("cpu", p.cpu), Math.max(0, p.cpu))}
				{@render row("Memory", `${humanSize(p.memUsed)} of ${humanSize(p.memTotal)}`, levelOf("memory", memory), memory)}
				{#if p.diskTotal > 0}
					{@render row("Disk /", `${humanSize(p.diskUsed)} of ${humanSize(p.diskTotal)}`, levelOf("disk", p.diskPercent), p.diskPercent)}
				{/if}
				{@render row("Load", [p.load1, p.load5, p.load15].map((n) => n.toFixed(2)).join("  "), loadLevel(p.load1, p.cores))}
				{@render row("Up", uptimeText(p.uptime), "ok")}
			</dl>
		</Popover.Content>
	</Popover.Root>
{/if}
