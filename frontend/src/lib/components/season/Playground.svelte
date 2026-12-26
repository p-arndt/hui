<script lang="ts">
	// The seasonal scene, standing on the status bar. With no tab open it plays across the empty
	// main panel, or in the subtle style in its corner; next to open tabs it moves into the sidebar,
	// behind the host list, so it never covers a terminal. The canvas lets every pointer event through: the scene listens on the
	// window and takes only presses that land on nothing the app itself uses.
	import { onMount, untrack } from "svelte";
	import { scenes } from "$lib/season-scenes";
	import { runStage, type StageHandle, type StageProps } from "$lib/season-scenes/stage";
	import { season } from "$lib/state/season.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { ws } from "$lib/state/workspace.svelte";

	/** Where a press belongs to the app. */
	const TAKEN =
		"button, a, input, textarea, label, header, footer, [contenteditable='true'], [data-alias], [role='button'], [role='option'], [role='treeitem'], [role='tab'], [role='separator'], .xterm, .cm-editor";

	/** The subtle style's corner of the start screen, in CSS pixels. */
	const CORNER = { width: 320, height: 200, right: 12 };

	let canvas = $state<HTMLCanvasElement>();
	let box = $state({ left: 0, top: 0, width: 0, height: 0 });
	const beside = $derived(ws.tabs.length > 0);
	const subtle = $derived(settings.seasonal === "subtle");
	const scale = $derived(beside ? 1 : subtle ? 1.15 : 1.6);
	const shown = $derived(!!season.current && box.width >= 120 && box.height >= 120);

	function measure(): void {
		const pane = document.getElementById(beside ? "sidebar" : "main")?.getBoundingClientRect();
		const bar = document.querySelector(".app-root > footer")?.getBoundingClientRect();
		if (!pane || !bar) return;
		const height = bar.top - pane.top;
		if (beside || !subtle) box = { left: pane.left, top: pane.top, width: pane.width, height };
		else {
			const width = Math.min(CORNER.width, pane.width);
			const tall = Math.min(CORNER.height, height);
			box = { left: Math.max(pane.left, pane.right - width - CORNER.right), top: bar.top - tall, width, height: tall };
		}
	}
	onMount(() => {
		const watch = new ResizeObserver(measure);
		for (const id of ["sidebar", "main"]) {
			const el = document.getElementById(id);
			if (el) watch.observe(el);
		}
		return () => watch.disconnect();
	});
	$effect(() => {
		void beside;
		void subtle;
		measure();
	});

	function accepts(e: PointerEvent): boolean {
		const t = e.target as Element | null;
		return !!t?.closest?.(".app-root") && !t.closest(TAKEN);
	}
	function showCursor(c: string | null): void {
		const root = document.querySelector<HTMLElement>(".app-root");
		if (root) root.style.cursor = c ?? "";
	}

	const props = $derived<StageProps>({
		width: box.width,
		height: box.height,
		calm: beside,
		scale,
		dark: settings.theme === "dark",
		awake: season.awake,
		still: season.still,
	});
	let handle = $state.raw<StageHandle | null>(null);

	$effect(() => {
		const now = season.current;
		const el = canvas;
		const style = settings.seasonal;
		if (!now || !el || style === "off") return;
		let gone = false;
		let running: StageHandle | null = null;
		void scenes[now][style]().then((create) => {
			if (gone) return;
			running = handle = runStage(el, create, untrack(() => props), accepts, showCursor);
		}, () => {}); // a scene that fails to load is no reason to bother anyone
		return () => {
			gone = true;
			running?.stop();
			handle = null;
		};
	});
	$effect(() => handle?.set(props));
</script>

{#if shown}
	{#key `${season.current} ${settings.seasonal}`}
		<canvas
			bind:this={canvas}
			class={{ beside }}
			style:left="{box.left}px"
			style:top="{box.top}px"
			style:width="{box.width}px"
			style:height="{box.height}px"
			aria-hidden="true"
		></canvas>
	{/key}
{/if}

<style>
	/* A layer of its own. Without one WebKit paints the canvas into the layer below, and blurs the
	 * whole backdrop art again for every frame. */
	canvas {
		position: absolute;
		z-index: 5;
		pointer-events: none;
		will-change: transform;
		transition: opacity 600ms ease;
	}
	canvas.beside {
		z-index: -1;
	}
	@starting-style {
		canvas {
			opacity: 0;
		}
	}
</style>
