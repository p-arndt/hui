<script lang="ts" module>
	import type { Tab } from "$lib/state/workspace.svelte";

	/** Open tabs grouped by host, hosts in the order their first tab appears. */
	export function groupOpenTabs(tabs: Tab[]): { alias: string; tabs: Tab[] }[] {
		const byAlias = new Map<string, Tab[]>();
		for (const t of tabs) {
			const list = byAlias.get(t.alias);
			if (list) list.push(t);
			else byAlias.set(t.alias, [t]);
		}
		return [...byAlias].map(([alias, tabs]) => ({ alias, tabs }));
	}
</script>

<script lang="ts">
	// The "Open" block on top of the host list (sidebar style "activity"): every open tab, under
	// its host. With split panes this is the one place that shows all of them at once.
	import { slide } from "svelte/transition";
	import { prefersReducedMotion } from "svelte/motion";
	import { cn } from "$lib/utils";
	import { asStatus, type Status } from "$lib/status";
	import { ws, type TabKind } from "$lib/state/workspace.svelte";
	import { focusContent } from "$lib/keys.svelte";
	import { Button } from "$lib/components/ui/button";
	import HostIcon from "$lib/components/common/HostIcon.svelte";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import FileCodeIcon from "@lucide/svelte/icons/file-code-2";
	import FolderTreeIcon from "@lucide/svelte/icons/folder-tree";
	import ContainerIcon from "@lucide/svelte/icons/container";
	import XIcon from "@lucide/svelte/icons/x";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import { tabColorValue } from "$lib/tab-colors";

	const TAB_ICON = {
		shell: SquareTerminalIcon,
		editor: FileCodeIcon,
		files: FolderTreeIcon,
		docker: ContainerIcon,
	} satisfies Record<TabKind, typeof SquareTerminalIcon>;

	/** How a host's connection shows: the line to its tabs, and a word unless all is well. */
	const LINE: Record<Status, { line: string; says: string }> = {
		connected: { line: "text-ok", says: "" },
		connecting: { line: "text-muted-foreground motion-safe:animate-pulse", says: "Connecting…" },
		lost: { line: "text-bad", says: "Lost" },
		reconnecting: { line: "text-warn motion-safe:animate-pulse", says: "Reconnecting…" },
		idle: { line: "text-muted-foreground/60", says: "" },
	};

	let {
		cursor = null,
		listFocused = false,
		onmenu,
	}: {
		/** The tab the sidebar's keyboard cursor (j/k, arrows) is on, if any. */
		cursor?: string | null;
		/** Whether the sidebar list has the keyboard, so the cursor reads as focus. */
		listFocused?: boolean;
		/** Right-click on a host header or one of its tabs: opens the host's menu at the pointer. */
		onmenu?: (alias: string, x: number, y: number, tab?: string) => void;
	} = $props();

	function menuFor(alias: string, tab?: string) {
		return (e: MouseEvent) => {
			if (!onmenu) return;
			e.preventDefault();
			onmenu(alias, e.clientX, e.clientY, tab);
		};
	}

	const openGroups = $derived(groupOpenTabs(ws.tabs));
	/** A tab's row makes its room gradually, so the hosts below glide instead of jumping. */
	const rowSlide = $derived({ duration: prefersReducedMotion.current ? 0 : 220 });

	/** Tabs on screen right now: the active one of every split group. */
	const shown = $derived(new Set(Object.values(ws.groups).map((g) => g.activeId)));
</script>

{#if ws.tabs.length}
	<section class="mb-2" aria-label="Open tabs">
		<div class="section-label relative flex h-6 items-center gap-1.5 px-2.5 rail:*:invisible rail:before:absolute rail:before:left-2.5 rail:before:h-px rail:before:w-3.5 rail:before:bg-foreground/15">
			<span>Open</span>
			<span class="measured ml-auto text-[10px] font-normal tabular-nums normal-case text-muted-foreground/60">{ws.tabs.length}</span>
		</div>
		{#each openGroups as g (g.alias)}
			{@const status = asStatus(ws.statuses[g.alias])}
			<!-- The whole row opens the host's menu, and the dots say so without having to point at it.
			     A narrow sidebar leaves their room to the name. The button's border makes up the pixel
			     that its padding is short of the host rows'. -->
			<Button
				variant="ghost"
				size="sm"
				tabindex={-1}
				aria-haspopup="menu"
				aria-label="Actions for {g.alias}"
				title={g.alias}
				class="group mb-0.5 h-8 w-full justify-start gap-2.5 rounded-md pr-2.5 pl-[9px] text-[13px] text-ink-2 transition-colors duration-(--dur-micro) hover:bg-hover hover:text-foreground"
				onclick={(e) => {
					const r = e.currentTarget.getBoundingClientRect();
					onmenu?.(g.alias, r.left, r.bottom);
				}}
				oncontextmenu={menuFor(g.alias)}
			>
				<HostIcon {status} />
				<span class={["truncate rail:hidden", LINE[status].says ? "max-w-3/4 shrink-0" : "min-w-0"]}>{g.alias}</span>
				{#if LINE[status].says}<span class={["min-w-0 truncate rail:hidden text-xs font-normal", status === "lost" ? "text-bad" : "text-muted-foreground"]}>{LINE[status].says}</span>{/if}
				{#if ws.colorOf(g.alias)}
					<span class="size-2 shrink-0 rounded-full rail:hidden" style:background={tabColorValue(ws.colorOf(g.alias)!)} aria-hidden="true"></span>
				{/if}
				<EllipsisIcon class="ml-auto hidden size-3.5 @min-[200px]:block shrink-0 text-muted-foreground transition-colors duration-(--dur-micro) group-hover:text-foreground" />
			</Button>
			<div class="flex flex-col gap-0.5">
				{#each g.tabs as t, i (t.key ?? t.id)}
					{@const focused = ws.activeTab === t.id}
					{@const visible = shown.has(t.id)}
					{@const Icon = TAB_ICON[t.kind]}
					{@const atCursor = cursor === t.id}
					<div class="group relative pl-7 motion-safe:transition-[padding] rail:pl-0" data-open-tab={t.id} transition:slide={rowSlide}>
						<!-- The line from the host to its tabs. It lights up tab by tab when the connection comes up. -->
						<span
							class={["pointer-events-none absolute rail:hidden inset-y-0 left-4 w-2.5 opacity-60 transition-colors duration-300 *:absolute *:left-0 *:border-current", LINE[status].line]}
							style:transition-delay="{i * 90}ms"
							aria-hidden="true"
						>
							<span class={["bottom-1/2 w-full rounded-bl-lg border-b-[1.5px] border-l-[1.5px]", i ? "-top-0.5" : "-top-1.5"]}></span>
							{#if i < g.tabs.length - 1}<span class="inset-y-0 border-l-[1.5px]"></span>{/if}
						</span>
						<Button
							variant="ghost"
							size="sm"
							tabindex={-1}
							title={t.title}
							class={cn(
								"h-8 w-full justify-start gap-2 rounded-md pr-2 pl-2 group-hover:pr-7 @min-[200px]:pr-7 rail:pr-0! rail:pl-[9px] text-[13px] font-normal text-ink-2 transition-colors duration-(--dur-micro) hover:bg-hover hover:text-foreground",
								// No side bar: the tab with the keyboard is raised like the active tab in the tab
								// bar; one on screen in another split gets the fill without the lift.
								focused && "bg-foreground/10 font-medium text-foreground shadow-(--shadow-raise) hover:bg-foreground/12",
								visible && !focused && "bg-foreground/6 text-foreground",
								atCursor && (listFocused ? "bg-foreground/5 text-foreground ring-1 ring-signal/40 ring-inset" : "bg-foreground/5"),
								t.exited && "text-muted-foreground italic",
							)}
							onclick={() => {
								ws.activate(t.id);
								focusContent();
							}}
							onmousedown={(e) => {
								// Middle button: no autoscroll, close instead (see onauxclick).
								if (e.button === 1) e.preventDefault();
							}}
							onauxclick={(e) => {
								if (e.button !== 1) return;
								e.preventDefault();
								ws.closeTab(t.id);
							}}
						>
							<Icon class="size-3.5 shrink-0" />
							<span class="min-w-0 flex-1 truncate rail:hidden text-left">{t.title}</span>
							{#if t.exited && !ws.returning(t)}
								<span class="shrink-0 text-[10px] not-italic group-hover:hidden rail:hidden">exited</span>
							{/if}
						</Button>
						<!-- A plain button like the tab bar's X: inside a tooltip trigger it took several
						     clicks to close. -->
						<button
							type="button"
							tabindex={-1}
							aria-label="Close {t.title}"
							title="Close tab"
							class="absolute top-1/2 right-1 flex rail:hidden size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,background-color,color] duration-(--dur-micro) group-hover:opacity-100 hover:bg-hover hover:text-foreground focus-visible:opacity-100"
							onclick={(e) => {
								e.stopPropagation();
								ws.closeTab(t.id);
							}}
						>
							<XIcon class="size-3" />
						</button>
					</div>
				{/each}
			</div>
		{/each}
	</section>
{/if}
