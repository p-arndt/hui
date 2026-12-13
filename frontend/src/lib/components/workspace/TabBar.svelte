<script lang="ts">
	import { keys } from "$lib/keys.svelte";
	import { fly, fade } from "svelte/transition";
	import { flip } from "svelte/animate";
	import { prefersReducedMotion } from "svelte/motion";
	import { tick } from "svelte";
	import TerminalSquareIcon from "@lucide/svelte/icons/terminal-square";
	import FileCode2Icon from "@lucide/svelte/icons/file-code-2";
	import FolderTreeIcon from "@lucide/svelte/icons/folder-tree";
	import XIcon from "@lucide/svelte/icons/x";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import { Button } from "$lib/components/ui/button";
	import { cn } from "$lib/utils";
	import { ws, type Tab } from "$lib/state/workspace.svelte";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { drag } from "./layout.svelte";

	/** One group's bar: its own tabs, its own active tab; the + and chevron act on the focused host. */
	let { groupId }: { groupId: string } = $props();

	let strip = $state<HTMLDivElement | null>(null);
	/** Sliding underline under the active tab, in strip coordinates. */
	let indicator = $state({ x: 0, w: 0, on: false });

	const tabs = $derived(ws.groupTabs(groupId));
	const activeId = $derived(ws.groups[groupId]?.activeId ?? null);
	const focused = $derived(ws.focusedId === groupId);
	const current = $derived(ws.currentAlias);
	const reduce = $derived(prefersReducedMotion.current);
	/** Insertion point shown while a dragged tab hovers this bar. */
	const dropIndex = $derived(drag.bar?.groupId === groupId ? drag.bar.index : null);

	// Keep the underline and the active tab in sync with the layout.
	$effect(() => {
		void tabs;
		const id = activeId;
		void tick().then(() => {
			if (!strip || !id) {
				indicator = { ...indicator, on: false };
				return;
			}
			const el = strip.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`);
			if (!el) return;
			indicator = { x: el.offsetLeft, w: el.offsetWidth, on: true };
			el.scrollIntoView({ block: "nearest", inline: "nearest" });
		});
	});

	/** A vertical wheel scrolls the strip sideways. */
	function onWheel(e: WheelEvent) {
		if (!strip || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
		strip.scrollLeft += e.deltaY;
	}

	function onDragStart(e: DragEvent, tab: Tab) {
		drag.tabId = tab.id;
		e.dataTransfer?.setData("text/plain", tab.title);
		if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
	}

	function setBar(index: number) {
		drag.zone = null;
		if (drag.bar?.groupId === groupId && drag.bar.index === index) return;
		drag.bar = { groupId, index };
	}

	function onTabDragOver(e: DragEvent, index: number) {
		if (!drag.tabId) return;
		e.preventDefault();
		// The bar owns this drag; the group area under it must not also take it.
		e.stopPropagation();
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		setBar(e.clientX < rect.left + rect.width / 2 ? index : index + 1);
	}

	function onStripDragOver(e: DragEvent) {
		if (!drag.tabId) return;
		e.preventDefault();
		e.stopPropagation();
		// Over the empty part of the strip: append.
		if (e.target === strip) setBar(tabs.length);
	}

	function onStripDragLeave(e: DragEvent) {
		if (strip?.contains(e.relatedTarget as Node | null)) return;
		if (drag.bar?.groupId === groupId) drag.bar = null;
	}

	function onStripDrop(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		const tabId = drag.tabId;
		const index = drag.bar?.groupId === groupId ? drag.bar.index : tabs.length;
		drag.tabId = null;
		drag.bar = null;
		drag.zone = null;
		if (tabId) ws.moveTabTo(tabId, groupId, index);
	}

	function endDrag() {
		drag.tabId = null;
		drag.bar = null;
		drag.zone = null;
	}

	function onAuxClick(e: MouseEvent, tab: Tab) {
		if (e.button === 1) ws.closeTab(tab.id);
	}
</script>

<div class="flex h-10 shrink-0 items-center gap-1 border-b pr-1.5 pl-1.5">
	<div
		bind:this={strip}
		role="tablist"
		tabindex="-1"
		class="relative flex h-full min-w-0 flex-initial items-center gap-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
		onwheel={onWheel}
		ondragover={onStripDragOver}
		ondragleave={onStripDragLeave}
		ondrop={onStripDrop}
	>
		{#each tabs as tab, index (tab.key ?? tab.id)}
			{@const active = tab.id === activeId}
			<div
				data-tab-id={tab.id}
				role="presentation"
				draggable="true"
				in:fly={{ y: 4, duration: reduce ? 0 : 180 }}
				out:fade={{ duration: reduce ? 0 : 100 }}
				animate:flip={{ duration: reduce ? 0 : 200 }}
				ondragstart={(e) => onDragStart(e, tab)}
				ondragend={endDrag}
				ondragover={(e) => onTabDragOver(e, index)}
				onauxclick={(e) => onAuxClick(e, tab)}
				class={cn(
					"group relative flex h-7 max-w-64 shrink-0 items-center gap-1.5 rounded-lg pr-0.5 pl-2.5 text-[13px] transition-[background-color,color,box-shadow] duration-(--dur-micro) [--wails-draggable:no-drag]",
					// The lifted pill marks the focused group's tab. An unfocused group keeps its active
					// tab visible, just quieter, and drops the lift so only one pill reads as current.
					active && focused &&
						"bg-foreground/[0.09] text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.25),inset_0_1px_0_rgb(255_255_255/0.05)]",
					active && !focused && "bg-foreground/[0.05] text-foreground/70",
					!active && "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
					drag.tabId === tab.id && "opacity-50",
				)}
			>
				{#if dropIndex === index && drag.tabId !== tab.id}
					<span class="absolute inset-y-1 -left-0.5 w-0.5 rounded-full bg-signal"></span>
				{:else if dropIndex === index + 1 && index === tabs.length - 1}
					<span class="absolute inset-y-1 -right-0.5 w-0.5 rounded-full bg-signal"></span>
				{/if}

				<button
					type="button"
					class="flex h-full min-w-0 items-center gap-1.5 rounded-sm"
					onclick={() => ws.activate(tab.id)}
					title={tab.title}
					aria-selected={active}
					role="tab"
				>
					{#if tab.kind === "files"}
						<FolderTreeIcon class="size-3.5 shrink-0" />
					{:else if tab.kind === "editor"}
						<FileCode2Icon class="size-3.5 shrink-0" />
					{:else}
						<TerminalSquareIcon class="size-3.5 shrink-0" />
					{/if}
					<StatusDot status={tab.exited ? undefined : ws.statuses[tab.alias]} />
					<span class={cn("truncate", tab.exited && "text-muted-foreground")}>{tab.title}</span>
				</button>

				{#if tab.exited && tab.kind !== "files"}
					<button
						type="button"
						class="flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-signal-text transition-[background-color] duration-(--dur-micro) hover:bg-foreground/[0.06]"
						title="Reconnect to {tab.alias}"
						onclick={(e) => {
							e.stopPropagation();
							void ws.reconnect(tab.alias);
						}}
					>
						<RotateCwIcon class="size-3" />Reconnect
					</button>
				{/if}

				<button
					type="button"
					aria-label="Close {tab.title}"
					title={keys.label("tab.close") ? `Close tab (${keys.label("tab.close")})` : "Close tab"}
					class={cn(
						"flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,background-color,color] duration-(--dur-micro) group-hover:opacity-100 hover:bg-foreground/[0.08] hover:text-foreground focus-visible:opacity-100",
						active && "opacity-100",
					)}
					onclick={() => ws.closeTab(tab.id)}
				>
					<XIcon class="size-3" />
				</button>
			</div>
		{/each}

		{#if indicator.on && focused}
			<span
				class="pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-signal transition-transform duration-200 ease-out"
				style="width: {indicator.w}px; transform: translateX({indicator.x}px)"
				aria-hidden="true"
			></span>
		{/if}
	</div>

	<div class="flex shrink-0 items-center gap-0.5 [--wails-draggable:no-drag]">
		<IconButton
			label={current ? `New shell on ${current}` : "New shell"}
			shortcut={keys.label("tab.new-shell")}
			disabled={!current}
			class="text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
			onclick={() => current && ws.openShell(current)}
		>
			<PlusIcon />
		</IconButton>

		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button
						{...props}
						size="icon-sm"
						variant="ghost"
						aria-label="More actions"
						title="More actions"
						class="text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
					>
						<ChevronDownIcon />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="w-48">
				<DropdownMenu.Item disabled={!current} onSelect={() => current && ws.openShell(current)}>
					New shell
				</DropdownMenu.Item>
				<DropdownMenu.Item disabled={!current} onSelect={() => current && ws.openFiles(current)}>
					Open files
				</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Item disabled={!current} onSelect={() => current && (ws.tunnelsFor = current)}>
					Tunnels…
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
</div>
