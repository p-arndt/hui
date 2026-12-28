<script lang="ts">
	// What a host row shows: status, alias with the filter's hits, colour, the tunnel marker, the
	// side text or the ⋯ button, and an optional second line. The row element itself (selection,
	// drag, flip animation) belongs to HostList.
	import type { Host, TunnelInfo } from "$bindings/hui/services/models";
	import { cn } from "$lib/utils";
	import { ws } from "$lib/state/workspace.svelte";
	import { tunnels } from "$lib/state/tunnels.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { Button } from "$lib/components/ui/button";
	import HostIcon from "$lib/components/common/HostIcon.svelte";
	import { tabColorLabel, tabColorValue } from "$lib/tab-colors";
	import { runs } from "./match";
	import { slotText, tunnelPort } from "./sections";
	import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
	import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";

	interface Props {
		host: Host;
		/** Alias characters the filter matched. */
		hit: number[];
		selected: boolean;
		connected: boolean;
		/** The ⋯ button: open the host's menu under it. */
		onmenu: (anchor: Element) => void;
	}
	let { host: h, hit, selected, connected, onmenu }: Props = $props();

	/** Listening ports shown before the rest is folded into "+n". */
	const MARKER_PORTS = 2;

	const saved = $derived(tunnels.byHost[h.alias] ?? []);
	const up = $derived(saved.filter((t) => t.running));
	const failed = $derived(tunnels.failed(h.alias));
	const side = $derived(slotText(h, settings.hostRowSide));
	/** An address is long and mostly cut off, so it waits until the row is pointed at or selected. The
	 *  side text only gets the room the name leaves. */
	const quiet = $derived(!selected && (settings.hostRowSide === "hostname" || settings.hostRowSide === "target"));
	const second = $derived(slotText(h, settings.hostRowSecond));
	const color = $derived(settings.colorFor(h.alias, h.group));

	/** Hover text of the tunnel marker: every saved tunnel with its state, failed ones with the reason. */
	function tunnelTip(list: TunnelInfo[]): string {
		return list
			.map((t) => {
				const label = tunnels.label(h.alias, t.forward);
				if (t.running) return `● ${label} · ${t.listen || `${t.forward.bindHost}:${t.forward.bindPort}`}`;
				return t.error ? `⚠ ${label}: ${t.error}` : `○ ${label} · stopped`;
			})
			.join("\n");
	}
</script>

<span class="flex h-6 shrink-0 items-center">
	<HostIcon status={ws.statuses[h.alias]} />
</span>
<!-- The second line runs under the whole first line, so it gets the row's full width. In a narrow
     sidebar the name has the row to itself, but for the icon of saved tunnels: the row's menu on
     right-click has the rest. -->
<div class="flex min-w-0 flex-1 flex-col">
	<div class="flex h-6 min-w-0 items-center gap-2.5">
		<!-- Connected hosts read brighter, so the list shows where you are logged in. -->
		<span
			class={cn(
				"min-w-0 truncate text-[13px] [font-variant-numeric:tabular-nums] rail:invisible",
				connected || selected ? "font-medium text-foreground" : "text-ink-2 group-hover:text-foreground",
			)}
		>
			{#each runs(h.alias, hit) as r, ri (ri)}{#if r.hit}<span class="text-signal-text">{r.text}</span>{:else}{r.text}{/if}{/each}
		</span>
		{#if color}
			<span
				class="-ml-1 size-2 shrink-0 rounded-full rail:hidden"
				style:background={tabColorValue(color)}
				role="img"
				aria-label="Tab colour {tabColorLabel(color)}"
				title="Tab colour: {tabColorLabel(color)}{settings.hostColor[h.alias] ? '' : ' (from its folder)'}"
			></span>
		{/if}
		<!-- The host's tunnels: the ports that are up, a warning for one that failed, else a dim ⇄.
		     Always there on a host that has tunnels, is connected or is selected, on hover elsewhere,
		     and right after the alias so it stays put when hovering swaps the side text for the buttons. -->
		<button
			type="button"
			tabindex={-1}
			data-tunnels-entry
			class={cn(
				"measured -mx-1 h-5 shrink-0 items-center gap-1 rounded-(--radius-chip) px-1 text-[10.5px] transition-colors duration-(--dur-micro) hover:bg-foreground/8 focus-visible:inline-flex",
				saved.length ? "inline-flex rail:hidden" : connected || selected ? "hidden @min-[200px]:inline-flex" : "hidden @min-[200px]:group-hover:inline-flex",
				up.length ? "text-cool" : "text-muted-foreground/60 hover:text-foreground",
			)}
			title={saved.length ? tunnelTip(saved) : "Add a tunnel (port forward)"}
			aria-label={saved.length
				? `Tunnels on ${h.alias}: ${up.length} of ${saved.length} running${failed.length ? `, ${failed.length} failed` : ""}`
				: `Add a tunnel to ${h.alias}`}
			onclick={(e) => {
				e.stopPropagation();
				tunnels.show(h.alias);
			}}
			ondblclick={(e) => e.stopPropagation()}
		>
			<ArrowLeftRightIcon class="size-3" aria-hidden="true" />
			{#if up.length}
				<span class="@max-[200px]:hidden">{up.slice(0, MARKER_PORTS).map(tunnelPort).join(" ")}{#if up.length > MARKER_PORTS}<span class="ml-1 opacity-70">+{up.length - MARKER_PORTS}</span>{/if}</span>
			{/if}
			{#if failed.length}<TriangleAlertIcon class="size-3 text-bad" aria-hidden="true" />{/if}
		</button>
		<span class={["min-w-0 flex-1", side && (quiet ? "group-hover:hidden" : "hidden")]} aria-hidden="true"></span>
		{#if side}
			<span class={["min-w-0 flex-1 truncate @max-[200px]:hidden text-right text-[11.5px] text-muted-foreground/80", quiet && "hidden @min-[200px]:group-hover:inline"]}>{side}</span>
		{/if}
		<Button
			variant="ghost"
			size="icon-xs"
			tabindex={-1}
			aria-label="Actions for {h.alias}"
			class="hidden @min-[200px]:group-hover:inline-flex focus-visible:inline-flex [&_svg]:size-3.5"
			onclick={(e) => {
				e.stopPropagation();
				onmenu(e.currentTarget);
			}}
			ondblclick={(e) => e.stopPropagation()}
		>
			<EllipsisIcon />
		</Button>
	</div>
	{#if second}
		<span class="-mt-0.5 truncate rail:invisible pb-0.5 text-[11.5px] leading-tight text-muted-foreground/70">{second}</span>
	{/if}
</div>
