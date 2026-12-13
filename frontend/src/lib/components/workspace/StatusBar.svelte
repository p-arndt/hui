<script lang="ts">
	import XIcon from "@lucide/svelte/icons/x";
	import { ConnStatus } from "$bindings/hui/services/index";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Kbd } from "$lib/components/ui/kbd";
	import { Progress } from "$lib/components/ui/progress";
	import { Separator } from "$lib/components/ui/separator";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { keys, type Zone } from "$lib/keys.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { isCancelled, ws } from "$lib/state/workspace.svelte";
	import { humanSize } from "$lib/components/files/format";
	import { addressOf } from "$lib/status";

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
	<Separator orientation="vertical" class="h-3!" />
{/snippet}

<footer class="flex h-7 shrink-0 items-center gap-3 border-t bg-chrome px-3 text-xs select-none [--wails-draggable:drag]">
	<!-- Where the keystrokes go, always first: the one thing a keyboard-driven UI must not hide. -->
	{#if keys.leader}
		<Badge variant="signal" class="measured font-semibold">LEADER</Badge>
	{:else if keys.zone}
		<Badge variant="signal" class="measured font-semibold uppercase" title="Your keys go here">⌨ {keys.zone}</Badge>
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
				<span class="truncate font-medium">{alias}</span>
			</span>
			{#if ws.active}
				{@render divider()}
				<Badge class="uppercase">{ws.active.kind}</Badge>
			{/if}
			{#if ws.where}
				{@render divider()}
				<span class="measured min-w-0 truncate text-muted-foreground" title={ws.where}>{ws.where}</span>
			{/if}
			{#if host}
				{@render divider()}
				<span class="measured min-w-0 truncate text-muted-foreground">{addressOf(host)}</span>
			{/if}
		</div>

		{@render divider()}
		<button
			type="button"
			title="Tunnels for {alias}"
			class="[--wails-draggable:no-drag]"
			onclick={() => (ws.tunnelsFor = alias)}
		>
			<Badge variant={tunnels > 0 ? "cool" : "default"} class="measured hover:bg-hover">⇄ {tunnels}</Badge>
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
