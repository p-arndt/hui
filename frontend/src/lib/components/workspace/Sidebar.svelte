<script lang="ts">
	// The sidebar and its edge. Pulled in all the way it is a rail with the list's icons, and the list
	// opens over the window while the pointer or the keyboard is in it, so nothing beside it moves.
	import { innerWidth } from "svelte/reactivity/window";
	import HostList from "$lib/components/hosts/HostList.svelte";
	import Drift from "$lib/components/season/Drift.svelte";
	import { SIDEBAR_PEEK, SIDEBAR_RAIL, loadSidebarWidth, saveSidebarWidth, sidebarMax, sidebarWidth } from "$lib/sidebar-width";
	import { ws } from "$lib/state/workspace.svelte";
	import SidebarHandle from "./SidebarHandle.svelte";

	/** Long enough that crossing the rail does not open it, and that a slip off it does not close it. */
	const OPEN_MS = 90;
	const CLOSE_MS = 180;
	/** The pointer ends a drag to the rail on top of it; that is not yet pointing at it. */
	const AFTER_RESIZE_MS = 600;

	/** As the user set it; a smaller window shows less of it without forgetting it. */
	let saved = $state(loadSidebarWidth());
	const windowWidth = $derived(innerWidth.current ?? 0);
	const width = $derived(sidebarWidth(saved, windowWidth));
	const rail = $derived(width === SIDEBAR_RAIL);

	let hovered = $state(false);
	let keyed = $state(false);
	let busy = $state(false);
	const peek = $derived(rail && ws.sidebarOpen && (hovered || keyed || busy));

	let timer: ReturnType<typeof setTimeout> | undefined;
	let resizedAt = -Infinity;

	function hover(on: boolean, ms: number) {
		clearTimeout(timer);
		timer = setTimeout(() => {
			timer = undefined;
			hovered = on;
		}, ms);
	}
	$effect(() => () => clearTimeout(timer));

	let inside = false;
	function onpointermove(e: PointerEvent) {
		if (inside || e.buttons || performance.now() - resizedAt < AFTER_RESIZE_MS) return;
		inside = true;
		hover(true, OPEN_MS);
	}
	function onpointerleave() {
		inside = false;
		hover(false, CLOSE_MS);
	}

	function onkeydown(e: KeyboardEvent) {
		if (!["Enter", "Escape", "Shift", "Control", "Alt", "Meta"].includes(e.key)) keyed = true;
	}
	function onfocusout(e: FocusEvent & { currentTarget: HTMLElement }) {
		if (!e.currentTarget.contains(e.relatedTarget as Node | null)) keyed = false;
	}
</script>

<!-- Hidden and not only without width: WebKit still paints the icons into the gutter then. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
	id="sidebar"
	inert={!ws.sidebarOpen}
	style:visibility={ws.sidebarOpen ? undefined : "hidden"}
	style:width="{ws.sidebarOpen ? width : 0}px"
	class={["relative shrink-0", rail && "z-20"]}
	{onpointermove}
	{onpointerleave}
	{onkeydown}
	{onfocusout}
>
	<div
		class={["absolute inset-y-0 left-0 isolate", rail && "transition-[width] duration-150 ease-out motion-reduce:transition-none"]}
		style:width="{peek ? SIDEBAR_PEEK : width}px"
	>
		<!-- A layer of its own: the blur would make the panel the frame of reference for a dragged row. -->
		{#if rail}
			<div class={["absolute inset-0 -z-10 transition-opacity duration-150 motion-reduce:transition-none", !peek && "opacity-0"]}>
				<!-- The glass alone lets the terminal's text through, right under the names. -->
				<div class="absolute inset-0 rounded-r-xl" style="background: color-mix(in oklab, var(--color-paper) 92%, transparent)"></div>
				<div class="popover-surface absolute inset-0 rounded-r-xl" style="--popover-fill: 86%"></div>
			</div>
		{/if}
		<div class="flex h-full flex-col overflow-hidden">
			<Drift />
			<HostList {rail} bind:busy />
		</div>
	</div>
</aside>
<!-- Pointing at the edge keeps an open rail open, but does not open it: there it is to be dragged. -->
<div class="contents" role="presentation" onpointerenter={() => peek && hover(true, 0)} onpointerleave={() => hover(false, CLOSE_MS)}>
	<SidebarHandle
		bind:open={ws.sidebarOpen}
		width={peek ? SIDEBAR_PEEK : width}
		offset={peek ? SIDEBAR_PEEK - width : 0}
		max={sidebarMax(windowWidth)}
		onresize={(w) => (saved = w)}
		onsettle={() => {
			saved = width;
			saveSidebarWidth(width);
			resizedAt = performance.now();
			hovered = false;
		}}
	/>
</div>
