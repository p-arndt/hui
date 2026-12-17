<script lang="ts">
	import XIcon from "@lucide/svelte/icons/x";
	import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
	import KeyboardIcon from "@lucide/svelte/icons/keyboard";
	import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
	import { ConnStatus } from "$bindings/hui/services/index";
	import { Button } from "$lib/components/ui/button";
	import { Progress } from "$lib/components/ui/progress";
	import * as Popover from "$lib/components/ui/popover";
	import TunnelsPopover from "$lib/components/tunnels/TunnelsPopover.svelte";
	import { keys, type Zone } from "$lib/keys.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { tunnels } from "$lib/state/tunnels.svelte";
	import { isCancelled, transferWords } from "$lib/transfers";
	import { humanSize } from "$lib/components/files/format";
	import { addressOf } from "$lib/status";

	/** Tonal chip: the mode is the one thing to read first, so it gets a fill rather than a border. */
	const modeChip =
		"measured inline-flex h-4 shrink-0 items-center gap-1 rounded-[var(--radius-chip)] bg-foreground/[0.06] px-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-signal-text uppercase";

	/** What the keys do in each zone. List hints only apply with vim keys on. */
	const HINT: Record<NonNullable<Zone>, string> = {
		hosts: "j k move · Enter open · l go to tab · / filter",
		files: "j k move · h l fold · Enter edit · F2 rename",
		editor: "Ctrl+S save",
		terminal: "Esc Esc hosts",
		palette: "",
	};

	const alias = $derived(ws.currentAlias);
	const host = $derived(ws.activeHost);
	const connected = $derived(!!alias && ws.statuses[alias] === ConnStatus.StatusConnected);
	const latency = $derived(alias ? ws.latency[alias] : undefined);
	const offline = $derived(!alias || (!ws.active && !connected));
	const showLatency = $derived(connected && latency !== undefined);

	// Tunnels of every host. The entry is always there, so tunnels can be found before the first one exists.
	const allTunnels = $derived(Object.entries(tunnels.byHost).flatMap(([a, list]) => list.map((t) => ({ alias: a, t }))));
	const running = $derived(allTunnels.filter(({ t }) => t.running));
	const failed = $derived(allTunnels.filter(({ t }) => !t.running && !!t.error).length);
	const tunnelsTitle = $derived.by(() => {
		if (allTunnels.length === 0) return "Forward ports to and from your hosts";
		const lines = running.map(({ alias: a, t }) => `${a}: ${tunnels.label(a, t.forward)} on ${t.listen || t.forward.bindPort}`);
		if (failed > 0) lines.push(`${failed} failed`);
		return lines.length ? lines.join("\n") : "No tunnel running";
	});

	const hint = $derived.by(() => {
		const z = keys.zone;
		if (!z || ((z === "hosts" || z === "files") && !settings.vimMode)) return "";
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
	class="flex h-7 shrink-0 items-center gap-2.5 px-3 text-[11.5px] text-muted-foreground select-none [--wails-draggable:drag]"
>
	<!-- Where the keystrokes go, always first: the one thing a keyboard-driven UI must not hide. -->
	{#if keys.leader}
		<span class={modeChip}>LEADER</span>
	{:else if keys.zone}
		<span class={modeChip} title="Your keys go here">
			<KeyboardIcon class="size-3" aria-hidden="true" />{keys.zone}
		</span>
		{#if hint}
			<span class="hidden shrink-0 text-muted-foreground lg:inline">{hint}</span>
		{/if}
		{@render divider()}
	{/if}

	{#if offline}
		<span class="text-muted-foreground">
			Not connected · {ws.hosts.length} {ws.hosts.length === 1 ? "host" : "hosts"}
		</span>
	{:else}
		{#if host}
			<span class="measured min-w-0 truncate">{addressOf(host)}</span>
		{/if}

		{#if showLatency}
			{#if host}{@render divider()}{/if}
			<span class="measured shrink-0 {latencyClass}" title="Round trip">{latency} ms</span>
		{/if}
	{/if}

	<div class="ml-auto flex min-w-0 items-center gap-3">
		{#if transfer}
			<div class="flex min-w-0 items-center gap-2 text-muted-foreground">
				{#if transfer.finished}
					<span class="measured truncate">
						{transferWords(transfer)[0]} of {transfer.name} cancelled
					</span>
				{:else}
					{#if transfer.total > 0}
						<Progress value={percent} class="w-20 shrink-0" aria-label="Transfer progress" />
					{/if}
					<span class="measured truncate">
						{transferWords(transfer)[1]}
						{transfer.name}
						{transfer.total > 0 ? `${percent}%` : transfer.done > 0 ? humanSize(transfer.done) : ""}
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
		<!-- At the far end, where nothing before it can push it: the left side changes with the focus
		     (zone chip, key hints), and an entry that moves between press and release swallows the click. -->
		<Popover.Root
			bind:open={tunnels.open}
			onOpenChangeComplete={(open) => {
				if (!open) tunnels.anchor = null;
			}}
		>
			<Popover.Trigger
				title={tunnelsTitle}
				aria-label="Tunnels: {running.length} running{failed > 0 ? `, ${failed} failed` : ''}"
				class="mr-1 inline-flex h-5 shrink-0 items-center gap-1.5 rounded-[var(--radius-chip)] px-1.5 transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:bg-foreground/[0.06] hover:text-foreground focus-visible:bg-foreground/[0.06] focus-visible:outline-none aria-expanded:bg-foreground/[0.06] aria-expanded:text-foreground {running.length > 0 ? 'text-cool' : ''}"
				onclick={() => {
					if (tunnels.open) return;
					tunnels.forAlias = tunnels.defaultHost();
					tunnels.anchor = null;
				}}
			>
				<ArrowLeftRightIcon class="size-3" aria-hidden="true" />
				{#if running.length > 0}
					<span><span class="measured">{running.length}</span> {running.length === 1 ? "tunnel" : "tunnels"}</span>
				{:else}
					Tunnels
				{/if}
				{#if failed > 0}<TriangleAlertIcon class="size-3 text-bad" aria-hidden="true" />{/if}
			</Popover.Trigger>
			<TunnelsPopover />
		</Popover.Root>
	</div>
</footer>
