<script lang="ts">
	import { tick } from "svelte";
	import ShellPane from "$lib/components/terminal/ShellPane.svelte";
	import FileBrowser from "$lib/components/files/FileBrowser.svelte";
	import DockerView from "$lib/components/docker/DockerView.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { cn } from "$lib/utils";
	import SleepingPane from "./SleepingPane.svelte";
	import SplitLayout from "./SplitLayout.svelte";
	import { clearDrag, drag, measureGroups, rects, zoneAt, zoneRect } from "./layout.svelte";

	// A group can move without resizing (its sibling went away); a size observer would miss that.
	$effect(() => {
		void ws.layout;
		void tick().then(measureGroups);
	});

	const overlay = $derived(drag.zone ? zoneRect(drag.zone) : null);

	function onDragOver(e: DragEvent) {
		if (!drag.tabId) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
		drag.bar = null;
		// The rects are relative to this area, the pointer to the viewport.
		const o = (e.currentTarget as HTMLElement).getBoundingClientRect();
		drag.zone = zoneAt(e.clientX - o.left, e.clientY - o.top);
	}

	function onDragLeave(e: DragEvent) {
		if ((e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) return;
		drag.zone = null;
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		const tabId = drag.tabId;
		const zone = drag.zone;
		clearDrag();
		if (tabId && zone) ws.dropTab(tabId, zone.groupId, zone.side);
	}
</script>

<!-- The tab bodies live in one flat layer over this area, keyed by tab key, so moving a tab between
     groups never re-parents its terminal (that would lose the scrollback). -->
<div
	data-body-origin
	class="relative min-h-0 flex-1"
	role="presentation"
	ondragover={onDragOver}
	ondragleave={onDragLeave}
	ondrop={onDrop}
>
	<div class="absolute inset-0">
		<SplitLayout node={ws.layout} />
	</div>

	<div class="pointer-events-none absolute inset-0">
		{#each ws.tabs as tab (tab.key ?? tab.id)}
			{@const gid = ws.groupOf(tab.id)}
			{@const rect = gid ? rects[gid] : undefined}
			{@const shown = !!gid && !!rect && ws.groups[gid]?.activeId === tab.id}
			{@const here = shown && gid === ws.focusedId}
			<div
				class={cn("pointer-events-auto absolute select-text", !shown && "hidden")}
				style="left:{rect?.left ?? 0}px;top:{rect?.top ?? 0}px;width:{rect?.width ?? 0}px;height:{rect?.height ?? 0}px"
				data-tab-active={here ? "" : undefined}
				onpointerdowncapture={() => {
					if (gid) ws.focusGroup(gid);
				}}
				onfocusin={() => {
					if (gid) ws.focusGroup(gid);
				}}
			>
				{#if tab.asleep}
					<SleepingPane {tab} {shown} />
				{:else if tab.kind === "files"}
					<!-- Files only refresh when shown; focus stays with the focused group. -->
					<FileBrowser {tab} active={shown} />
				{:else if tab.kind === "docker"}
					<DockerView {tab} active={shown} />
				{:else}
					<!-- The terminal's active also focuses it, so only the focused group's tab gets it. -->
					<ShellPane {tab} active={here} />
				{/if}
			</div>
		{/each}
	</div>

	{#if overlay}
		<div
			class="pointer-events-none absolute z-10 rounded-lg border-2 border-signal bg-signal-soft"
			style="left:{overlay.left}px;top:{overlay.top}px;width:{overlay.width}px;height:{overlay.height}px"
			aria-hidden="true"
		></div>
	{/if}
</div>
