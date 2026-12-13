<script lang="ts">
	import XIcon from "@lucide/svelte/icons/x";
	import { ConnStatus } from "$bindings/hui/services/index";
	import { Button } from "$lib/components/ui/button";
	import { Kbd } from "$lib/components/ui/kbd";
	import { Progress } from "$lib/components/ui/progress";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { keys, type Zone } from "$lib/keys.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { isCancelled, ws } from "$lib/state/workspace.svelte";
	import { humanSize } from "$lib/components/files/format";
	import { addressOf } from "$lib/status";

	/** Tonal chip: the mode is the one thing to read first, so it gets a fill rather than a border. */
	const modeChip =
		"measured inline-flex h-4 shrink-0 items-center rounded-[var(--radius-chip)] bg-foreground/[0.06] px-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-signal-text uppercase";

	/** What the keys do in each zone. List hints only apply with vim keys on. */
	const HINT: Record<NonNullable<Zone>, string> = {
		hosts: "j k move · Enter shell · l open · / filter",
		files: "j k move · h l fold · Enter edit · F2 rename",
		editor: "Ctrl+S save",
		terminal: "Esc Esc hosts",
		palette: "",
	};

	const alias = $derived(ws.currentAlias);
	const host = $derived(ws.activeHost);
	const connected = $derived(!!alias && ws.statuses[alias] === ConnStatus.StatusConnected);
	const latency = $derived(alias ? ws.latency[alias] : undefined);
	const tunnels = $derived(alias ? ws.runningTunnels(alias) : 0);

	const hint = $derived.by(() => {
		const z = keys.zone;
		if (!z || ((z === "hosts" || z === "files") && !settings.vimKeys)) return "";
		const leader = z === "terminal" && keys.leaderLabel ? ` · ${keys.leaderLabel} leader` : "";
		return HINT[z] + leader;
	});

	const latencyClass = $derived(
		latency === undefined ? "text-muted-foreground" : latency < 80 ? "text-ok" : latency < 250 ? "text-warn" : "text-bad",
	);

	/** The transfer to show: the newest one still running, or one the user just cancelled. */
	const transfer = $derived(ws.transfers.findLast((t) => !t.finished || isCancelled(t)));
	const percent = $derived(
		transfer && transfer.total > 0 ? Math.min(100, Math.round((transfer.done / transfer.total) * 100)) : 0,
	);
</script>

{#snippet divider()}
	<span class="shrink-0 text-muted-foreground/50" aria-hidden="true">·</span>
{/snippet}

<footer
	class="flex h-7 shrink-0 items-center gap-2.5 border-t bg-chrome px-3 text-[11.5px] text-muted-foreground select-none [--wails-draggable:drag]"
>
	<!-- Where the keystrokes go, always first: the one thing a keyboard-driven UI must not hide. -->
	{#if keys.leader}
		<span class={modeChip}>LEADER</span>
	{:else if keys.zone}
		<span class={modeChip} title="Your keys go here">⌨ {keys.zone}</span>
		{#if hint}
			<span class="hidden shrink-0 text-muted-foreground lg:inline">{hint}</span>
		{/if}
		{@render divider()}
	{/if}

	{#if !alias || (!ws.active && !connected)}
		<span class="text-muted-foreground">
			Not connected · {ws.hosts.length} {ws.hosts.length === 1 ? "host" : "hosts"}
		</span>
	{:else}
		<div class="flex min-w-0 items-center gap-2.5">
			<span class="flex min-w-0 items-center gap-1.5">
				<StatusDot status={ws.statuses[alias]} />
				<span class="truncate text-foreground">{alias}</span>
			</span>
			{#if ws.active}
				{@render divider()}
				<span class="shrink-0 text-[11px] font-medium tracking-[0.08em] text-muted-foreground/80 uppercase">{ws.active.kind}</span>
			{/if}
			{#if ws.where}
				{@render divider()}
				<span class="measured min-w-0 truncate" title={ws.where}>{ws.where}</span>
			{/if}
			{#if host}
				{@render divider()}
				<span class="measured min-w-0 truncate">{addressOf(host)}</span>
			{/if}
		</div>

		{@render divider()}
		<button
			type="button"
			title="Tunnels for {alias}"
			class="measured shrink-0 transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:text-foreground {tunnels > 0 ? 'text-cool' : ''}"
			onclick={() => (ws.tunnelsFor = alias)}
		>
			⇄ {tunnels}
		</button>

		{#if connected && latency !== undefined}
			<span class="measured shrink-0 {latencyClass}" title="Round trip">{latency} ms</span>
		{/if}
	{/if}

	<div class="ml-auto flex min-w-0 items-center gap-3">
		{#if transfer}
			<div class="flex min-w-0 items-center gap-2 text-muted-foreground">
				{#if transfer.finished}
					<span class="measured truncate">
						{transfer.direction === "upload" ? "Upload" : "Download"} of {transfer.name} cancelled
					</span>
				{:else}
					{#if transfer.total > 0}
						<Progress value={percent} class="w-20 shrink-0" aria-label="Transfer progress" />
					{/if}
					<span class="measured truncate">
						{transfer.direction === "upload" ? "Uploading" : "Downloading"}
						{transfer.name}
						{transfer.total > 0 ? `${percent}%` : humanSize(transfer.done)}
					</span>
					<Button
						variant="ghost"
						size="icon-xs"
						class="shrink-0 [--wails-draggable:no-drag]"
						aria-label="Cancel transfer"
						title="Cancel transfer"
						onclick={() => void ws.cancelTransfer(transfer.id)}
					>
						<XIcon />
					</Button>
				{/if}
			</div>
		{/if}

		<button
			type="button"
			class="flex shrink-0 items-center gap-1.5 text-muted-foreground transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:text-foreground"
			onclick={() => (ws.paletteOpen = true)}
		>
			{#if keys.label("app.palette")}<Kbd>{keys.label("app.palette")}</Kbd>{/if}
			<span>palette</span>
		</button>
	</div>
</footer>
