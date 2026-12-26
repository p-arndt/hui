<script lang="ts">
	import { keys } from "$lib/keys.svelte";
	import { cubicOut } from "svelte/easing";
	import { flip } from "svelte/animate";
	import { prefersReducedMotion } from "svelte/motion";
	import { tick } from "svelte";
	import TerminalSquareIcon from "@lucide/svelte/icons/terminal-square";
	import FileCode2Icon from "@lucide/svelte/icons/file-code-2";
	import FolderTreeIcon from "@lucide/svelte/icons/folder-tree";
	import ContainerIcon from "@lucide/svelte/icons/container";
	import XIcon from "@lucide/svelte/icons/x";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import { Button } from "$lib/components/ui/button";
	import { cn } from "$lib/utils";
	import { ws, type Tab } from "$lib/state/workspace.svelte";
	import { tunnels } from "$lib/state/tunnels.svelte";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { asStatus } from "$lib/status";
	import { drag } from "./layout.svelte";
	import { tabColorValue } from "$lib/tab-colors";

	/** One group's bar: its own tabs, its own active tab; the + and chevron act on the focused host. */
	let { groupId }: { groupId: string } = $props();

	let strip = $state<HTMLDivElement | null>(null);

	const tabs = $derived(ws.groupTabs(groupId));
	const activeId = $derived(ws.groups[groupId]?.activeId ?? null);
	const focused = $derived(ws.focusedId === groupId);
	const current = $derived(ws.currentAlias);
	const reduce = $derived(prefersReducedMotion.current);
	/** Insertion point shown while a dragged tab hovers this bar. */
	const dropIndex = $derived(drag.bar?.groupId === groupId ? drag.bar.index : null);

	/** Tabs still growing into the strip. */
	const entering = new WeakSet<Element>();

	/** Makes room for a new tab gradually and gives it back on close, so what comes after the tab
	 *  glides. A negative margin, not a width: the tab keeps its size and its title is not cut off. */
	function grow(node: HTMLElement, _: unknown, { direction }: { direction?: string } = {}) {
		if (direction === "in") entering.add(node);
		const w = node.offsetWidth + 2; // and the strip's gap
		return {
			duration: reduce ? 0 : 220,
			easing: cubicOut,
			css: (t: number, u: number) => `opacity: ${t}; margin-right: ${-u * w}px`,
		};
	}

	// Keep the active tab in view when the layout changes. A growing one is scrolled to at its end:
	// before that the strip is too short for it, and scrolling would push the other tabs aside.
	$effect(() => {
		void tabs;
		const id = activeId;
		if (!id) return;
		void tick().then(() => {
			const el = strip?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`);
			if (el && !entering.has(el)) el.scrollIntoView({ block: "nearest", inline: "nearest" });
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

<div class="flex h-10 shrink-0 items-center gap-1 pr-1.5 pl-1.5">
	<div
		bind:this={strip}
		role="tablist"
		tabindex="-1"
		class="relative flex h-full min-w-0 flex-initial items-center gap-0.5 overflow-x-auto overflow-y-hidden scrollbar-none [&::-webkit-scrollbar]:hidden"
		onwheel={onWheel}
		ondragover={onStripDragOver}
		ondragleave={onStripDragLeave}
		ondrop={onStripDrop}
	>
		{#each tabs as tab, index (tab.key ?? tab.id)}
			{@const active = tab.id === activeId}
			{@const color = ws.colorOf(tab.alias)}
			<div
				data-tab-id={tab.id}
				role="presentation"
				draggable="true"
				in:grow
				onintroend={(e) => {
					entering.delete(e.currentTarget);
					if (tab.id === activeId) e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
				}}
				out:grow
				animate:flip={{ duration: reduce ? 0 : 220 }}
				ondragstart={(e) => onDragStart(e, tab)}
				ondragend={endDrag}
				ondragover={(e) => onTabDragOver(e, index)}
				onauxclick={(e) => onAuxClick(e, tab)}
				class={cn(
					// relative!: animate:flip makes a closing tab absolute, which in this flex row throws it to the
					// far left. It stays in its place and closes the gap itself (grow).
					"group relative! flex h-7 max-w-64 shrink-0 items-center gap-1.5 rounded-lg pr-0.5 pl-2.5 text-[13px] transition-[background-color,color,box-shadow] duration-(--dur-micro) [--wails-draggable:no-drag]",
					// The lifted pill marks the focused group's tab. An unfocused group keeps its active
					// tab visible, just quieter, and drops the lift so only one pill reads as current.
					active && focused && "bg-foreground/9 text-foreground shadow-(--shadow-raise)",
					active && !focused && "bg-foreground/5 text-foreground/70",
					!active && "text-muted-foreground hover:bg-hover hover:text-foreground",
					drag.tabId === tab.id && "opacity-50",
				)}
			>
				{#if color}
					<!-- The host's colour, so a prod shell never passes for staging. -->
					<span
						class={cn("pointer-events-none absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full transition-opacity duration-(--dur-micro)", !active && "opacity-55")}
						style:background={tabColorValue(color)}
						aria-hidden="true"
					></span>
				{/if}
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
					{:else if tab.kind === "docker"}
						<ContainerIcon class="size-3.5 shrink-0" />
					{:else if tab.kind === "editor"}
						<FileCode2Icon class="size-3.5 shrink-0" />
					{:else}
						<TerminalSquareIcon class="size-3.5 shrink-0" />
					{/if}
					<!-- Only when there is something to say: a working connection is the normal case. -->
					{#if tab.exited || asStatus(ws.statuses[tab.alias]) !== "connected"}
						<StatusDot status={tab.exited && !ws.returning(tab) ? undefined : ws.statuses[tab.alias]} />
					{/if}
					<span class={cn("truncate", tab.exited && "text-muted-foreground")}>{tab.title}</span>
				</button>

				{#if tab.exited && !tab.once}
					<button
						type="button"
						class="flex size-5 shrink-0 items-center justify-center rounded-md text-signal-text transition-[background-color] duration-(--dur-micro) hover:bg-hover"
						title="Reconnect to {tab.alias}"
						aria-label="Reconnect to {tab.alias}"
						onclick={(e) => {
							e.stopPropagation();
							void ws.reconnect(tab.alias);
						}}
					>
						<RotateCwIcon class="size-3.5" />
					</button>
				{/if}

				<button
					type="button"
					aria-label="Close {tab.title}"
					title={keys.label("tab.close") ? `Close tab (${keys.label("tab.close")})` : "Close tab"}
					class={cn(
						"flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,background-color,color] duration-(--dur-micro) group-hover:opacity-100 hover:bg-hover hover:text-foreground focus-visible:opacity-100",
						active && "opacity-100",
					)}
					onclick={() => ws.closeTab(tab.id)}
				>
					<XIcon class="size-3.5" />
				</button>
			</div>
		{/each}
	</div>

	<div class="flex shrink-0 items-center gap-0.5 [--wails-draggable:no-drag]">
		<IconButton
			label={current ? `New shell on ${current}` : "New shell"}
			shortcut={keys.label("tab.new-shell")}
			disabled={!current}
			class="text-muted-foreground hover:bg-hover hover:text-foreground"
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
						class="text-muted-foreground hover:bg-hover hover:text-foreground"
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
				<DropdownMenu.Item disabled={!current} onSelect={() => current && ws.openDocker(current)}>
					Docker
				</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Item disabled={!current} onSelect={() => current && tunnels.show(current)}>
					Tunnels…
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
</div>
