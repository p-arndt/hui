<script lang="ts">
	// Body of the status bar's tunnels popover: every host that has tunnels, each with its list
	// (HostTunnels: start, stop, add, edit in place). ws.tunnelsFor puts one host first, and shows
	// it even without tunnels, so "Tunnels" on a host lands on that host's own list.
	import PlusIcon from "@lucide/svelte/icons/plus";
	import * as Popover from "$lib/components/ui/popover";
	import { Button } from "$lib/components/ui/button";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import HostTunnels, { escapeTunnelForm, focusTunnelForm, tunnelFormDirty } from "./HostTunnels.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { addressOf, asStatus } from "$lib/status";

	const STATUS_WORD: Record<string, string> = {
		idle: "",
		connecting: "connecting…",
		connected: "",
		lost: "connection lost",
	};

	const count = (alias: string) => (ws.tunnels[alias] ?? []).length;

	/** The host put first, as long as it still exists. */
	const focus = $derived(ws.hosts.some((h) => h.alias === ws.tunnelsFor) ? ws.tunnelsFor : null);
	/** Hosts shown with their tunnels: the focused one, then the others that have any, in list order. */
	const shown = $derived([
		...ws.hosts.filter((h) => h.alias === focus),
		...ws.hosts.filter((h) => h.alias !== focus && count(h.alias) > 0),
	]);
	/** Hosts a first tunnel can still be added to. */
	const others = $derived(ws.hosts.filter((h) => !shown.includes(h)));
	const total = $derived(ws.hosts.reduce((n, h) => n + count(h.alias), 0));
	const running = $derived(ws.hosts.reduce((n, h) => n + ws.runningTunnels(h.alias), 0));

	/** The list of hosts to pick one for a first tunnel. Open by itself while nothing else is shown. */
	let picking = $state(false);
	const pickerOpen = $derived(picking || shown.length === 0);
	let scroller = $state<HTMLElement | null>(null);

	// The host row it opened next to can leave the DOM (filter, folded folder, rename): fall back
	// to the status bar entry rather than float at a detached element. A removed element reports a
	// zero size to its ResizeObserver.
	$effect(() => {
		const anchor = ws.tunnelsAnchor;
		if (!anchor) return;
		if (!anchor.isConnected) {
			ws.tunnelsAnchor = null;
			return;
		}
		const ro = new ResizeObserver(() => {
			if (!anchor.isConnected && ws.tunnelsAnchor === anchor) ws.tunnelsAnchor = null;
		});
		ro.observe(anchor);
		return () => ro.disconnect();
	});

	function pick(alias: string) {
		picking = false;
		ws.tunnelsFor = alias;
		scroller?.scrollTo({ top: 0 });
	}
</script>

<!-- Next to the host row it was opened from, else above its status bar entry. -->
<Popover.Content
	customAnchor={ws.tunnelsAnchor}
	side={ws.tunnelsAnchor ? "right" : "top"}
	align={ws.tunnelsAnchor ? "start" : "end"}
	sideOffset={8}
	collisionPadding={8}
	class="flex w-[440px] max-w-[calc(100vw-1rem)] flex-col gap-0 p-0"
	role="dialog"
	aria-label="Tunnels"
	onEscapeKeydown={escapeTunnelForm}
	onInteractOutside={(e) => {
		// A stray click must not throw away a half-typed tunnel, and a host row's ⇄ moves the
		// popover to that host rather than closing it under the click.
		const onEntry = e.target instanceof Element && !!e.target.closest("[data-tunnels-entry]");
		if (onEntry || tunnelFormDirty()) e.preventDefault();
	}}
	onOpenAutoFocus={(e) => {
		if (focusTunnelForm()) e.preventDefault();
	}}
	onCloseAutoFocus={() => (picking = false)}
>
	<header class="flex items-baseline gap-2 px-4 pt-3 pb-2">
		<h2 class="text-[13px] font-medium text-ink">Tunnels</h2>
		{#if total > 0}
			<span class="measured ml-auto text-[11.5px] {running > 0 ? 'text-cool' : 'text-muted-foreground'}">
				{running} of {total} running
			</span>
		{/if}
	</header>

	<div
		bind:this={scroller}
		class="flex max-h-[min(70vh,calc(100vh_-_5rem))] flex-col gap-3.5 overflow-y-auto px-2 pb-2.5"
	>
		{#if total === 0}
			<!-- First use: say what a tunnel is, with the port numbers the form below asks for. -->
			<p class="px-2 text-xs leading-relaxed text-muted-foreground">
				Reach a port on a server as if it ran here, e.g. its Postgres on
				<span class="measured text-ink-2">5432</span> at
				<span class="measured text-ink-2">localhost:5433</span>. A tunnel is saved with its host and can start with every
				connection.
			</p>
		{/if}

		{#each shown as h (h.alias)}
			{@const word = STATUS_WORD[asStatus(ws.statuses[h.alias])]}
			<section aria-label="Tunnels on {h.alias}">
				<HostTunnels alias={h.alias} autoAdd={h.alias === focus}>
					{#snippet heading()}
						<StatusDot status={ws.statuses[h.alias]} />
						<h3 class="min-w-0 truncate text-[12.5px] font-medium text-ink" title={addressOf(h)}>{h.alias}</h3>
						{#if word}<span class="shrink-0 text-[11px] text-muted-foreground">{word}</span>{/if}
					{/snippet}
				</HostTunnels>
			</section>
		{/each}

		{#if ws.hosts.length === 0}
			<div class="flex items-center justify-between gap-3 px-2 pb-1">
				<p class="text-xs text-muted-foreground">Tunnels belong to a host. Add one first.</p>
				<Button
					size="xs"
					onclick={() => {
						ws.tunnelsOpen = false;
						ws.editHost(null);
					}}
				>
					<PlusIcon />New host
				</Button>
			</div>
		{:else if others.length > 0}
			<section class="flex flex-col gap-1">
				{#if pickerOpen}
					<h3 class="section-label px-2">Add a tunnel to</h3>
				{:else}
					<Button variant="ghost" size="xs" class="ml-1 self-start" onclick={() => (picking = true)}>
						<PlusIcon />Tunnel for another host
					</Button>
				{/if}
				{#if pickerOpen}
					<div class="flex max-h-44 flex-col overflow-y-auto rounded-xl bg-foreground/[0.035] p-1">
						{#each others as h (h.alias)}
							<button
								type="button"
								class="flex h-7 shrink-0 items-center gap-2.5 rounded-lg px-2 text-left transition-colors duration-(--dur-micro) hover:bg-foreground/[0.05] focus-visible:bg-foreground/[0.07] focus-visible:outline-none"
								onclick={() => pick(h.alias)}
							>
								<StatusDot status={ws.statuses[h.alias]} />
								<span class="min-w-0 truncate text-[12.5px] text-ink">{h.alias}</span>
								<span class="measured ml-auto min-w-0 truncate text-[11px] text-muted-foreground/80">{addressOf(h, false)}</span>
							</button>
						{/each}
					</div>
				{/if}
			</section>
		{/if}
	</div>
</Popover.Content>
