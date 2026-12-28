<script lang="ts">
	// The gutter between the sidebar and the main panel: drag it, or focus it and use the arrow keys.
	// Dragging stops at the rail and never hides the sidebar. While it is hidden the gutter
	// sits at the window's edge and pulls it back out.
	import { SIDEBAR_MIN, SIDEBAR_RAIL } from "$lib/sidebar-width";

	const STEP = 16;

	interface Props {
		/** The width on screen. */
		width: number;
		max: number;
		open: boolean;
		/** How far the edge stands out over the window, while the rail is open. */
		offset?: number;
		/** The width asked for, which may lie outside the limits. */
		onresize: (width: number) => void;
		/** A drag or key press is over: the width is final. */
		onsettle: () => void;
	}
	let { width, max, open = $bindable(), offset = 0, onresize, onsettle }: Props = $props();

	/** Where the drag began: pointer x minus sidebar width. Null while nothing is dragged. */
	let grab = $state<number | null>(null);

	function onpointerdown(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (e.button !== 0) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		grab = e.clientX - (open ? width : 0);
	}

	function onpointermove(e: PointerEvent) {
		if (grab === null) return;
		const wanted = e.clientX - grab;
		if (!open) {
			if (wanted < SIDEBAR_RAIL / 2) return;
			open = true;
		}
		onresize(wanted);
	}

	function onlostpointercapture() {
		if (grab === null) return;
		grab = null;
		if (open) onsettle();
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.ctrlKey || e.altKey || e.metaKey) return;
		if (e.key === "Enter") open = !open;
		else if (!open && e.key === "ArrowRight") open = true;
		else {
			// One press crosses the gap between the rail and the narrowest list.
			const to = {
				ArrowLeft: width <= SIDEBAR_MIN ? SIDEBAR_RAIL : Math.max(width - STEP, SIDEBAR_MIN),
				ArrowRight: Math.max(width + STEP, SIDEBAR_MIN),
				Home: SIDEBAR_RAIL,
				End: max,
			}[e.key];
			if (to === undefined || !open) return;
			onresize(to);
			onsettle();
		}
		e.preventDefault();
	}
</script>

<!-- A focusable separator is a widget (WAI-ARIA window splitter), which the a11y rules do not know. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	role="separator"
	aria-orientation="vertical"
	aria-label="Resize sidebar"
	aria-controls="sidebar"
	aria-valuemin={SIDEBAR_RAIL}
	aria-valuemax={max}
	aria-valuenow={width}
	tabindex="0"
	class={["group/handle relative w-2 shrink-0 cursor-ew-resize touch-none", offset ? "z-30" : "z-20"]}
	style="outline: none"
	style:left="{offset}px"
	{onpointerdown}
	{onpointermove}
	{onlostpointercapture}
	{onkeydown}
	onmousedown={(e) => e.preventDefault()}
>
	<!-- The gutter is hard to hit; this reaches into the panel's padding. Not to the left, where the
	     list has its scrollbar. -->
	<span class="absolute inset-y-0 left-0 -right-1"></span>
	<!-- The grip says that the edge can be dragged. It also shows the focus: a ring would frame the whole
	     height of the window. On an open rail it sits inside the edge, clear of the terminal's text. -->
	<span
		class={[
			"pointer-events-none absolute top-1/2 h-10 w-[3px] -translate-1/2 rounded-full transition-[height,background-color,opacity] duration-(--dur-micro) group-hover/handle:h-14 group-hover/handle:bg-foreground/70 group-hover/handle:opacity-100 group-focus-visible/handle:bg-signal group-focus-visible/handle:opacity-100 motion-reduce:transition-none",
			offset ? "-left-1" : "left-1/2",
			grab !== null ? "h-14 bg-foreground/70" : "bg-foreground/30",
			!open && grab === null && "opacity-0",
		]}
	></span>
	<!-- Past the limits the pointer leaves the gutter; this keeps the resize cursor over everything. -->
	{#if grab !== null}<div class="fixed inset-0 z-50 cursor-ew-resize"></div>{/if}
</div>
