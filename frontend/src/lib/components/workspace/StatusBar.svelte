<script lang="ts">
	import XIcon from "@lucide/svelte/icons/x";
	import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
	import KeyboardIcon from "@lucide/svelte/icons/keyboard";
	import OctagonXIcon from "@lucide/svelte/icons/octagon-x";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import { agent } from "$lib/state/agent.svelte";
	import { ConnStatus } from "$bindings/hui/services/index";
	import { Button } from "$lib/components/ui/button";
	import { Progress } from "$lib/components/ui/progress";
	import { keys, type Zone } from "$lib/keys.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { isCancelled, transferWords, ws } from "$lib/state/workspace.svelte";
	import { humanSize } from "$lib/components/files/format";
	import { addressOf } from "$lib/status";

	/** Tonal chip: the mode is the one thing to read first, so it gets a fill rather than a border. */
	const modeChip =
		"measured inline-flex h-4 shrink-0 items-center gap-1 rounded-[var(--radius-chip)] bg-foreground/[0.06] px-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-signal-text uppercase";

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

	{#if !alias || (!ws.active && !connected)}
		<span class="text-muted-foreground">
			Not connected · {ws.hosts.length} {ws.hosts.length === 1 ? "host" : "hosts"}
		</span>
	{:else}
		{#if host}
			<span class="measured min-w-0 truncate">{addressOf(host)}</span>
			{@render divider()}
		{/if}

		<button
			type="button"
			title="Tunnels for {alias}"
			class="measured inline-flex shrink-0 items-center gap-1 transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:text-foreground {tunnels > 0 ? 'text-cool' : ''}"
			onclick={() => (ws.tunnelsFor = alias)}
		>
			<ArrowLeftRightIcon class="size-3" aria-hidden="true" />{tunnels}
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

		<!-- SPIKE: the agent interface, only while it is on. -->
		{#if agent.enabled}
			<div class="flex shrink-0 items-center gap-1 [--wails-draggable:no-drag]">
				<button
					type="button"
					title="Agent activity · {agent.clientCount} connected · {agent.pending} waiting for you"
					class={[
						"measured inline-flex h-4 shrink-0 cursor-default items-center gap-1 rounded-[var(--radius-chip)] px-1.5 text-[10.5px] font-semibold tracking-[0.08em] transition-colors duration-(--dur-micro)",
						agent.pending > 0
							? "bg-signal-soft text-signal-text"
							: "bg-foreground/[0.06] text-muted-foreground hover:bg-foreground/[0.1] hover:text-foreground",
					]}
					onclick={() => (agent.activityOpen = true)}
				>
					AGENT
					<span class="measured font-normal tracking-normal">{agent.clientCount}</span>
					{#if agent.pending > 0}
						<span class="measured font-normal tracking-normal">· {agent.pending} waiting</span>
					{/if}
				</button>
				<IconButton
					label="Kill switch: disconnect every agent and turn the interface off"
					side="top"
					size="icon-xs"
					class="hover:text-bad"
					onclick={() => void agent.kill()}
				>
					<OctagonXIcon class="size-3.5" />
				</IconButton>
			</div>
		{/if}
	</div>
</footer>
