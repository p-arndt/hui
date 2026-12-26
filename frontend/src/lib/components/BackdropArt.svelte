<script lang="ts">
	// One of hui's backgrounds, or the user's photo, filling whatever box the class gives it.
	import type { Art } from "$lib/appearance";
	import { ART_HEIGHT, ART_WIDTH } from "$lib/backdrop-art";
	import { settings } from "$lib/state/settings.svelte";
	import { artImage } from "./art/art-image";

	let { variant, class: klass = "" }: { variant: Art | "custom"; class?: string } = $props();

	/** Draws the art as large as the canvas shows it. The old picture stays until the new one is ready. */
	const draw = (art: Art, dark: boolean) => (canvas: HTMLCanvasElement) => {
		let current = true;
		void artImage(art, dark).then((image) => {
			if (!current) return;
			const shown = Math.max(canvas.clientWidth, (canvas.clientHeight * ART_WIDTH) / ART_HEIGHT) || ART_WIDTH;
			const width = Math.round(shown * devicePixelRatio);
			const height = Math.round((width * ART_HEIGHT) / ART_WIDTH);
			// Setting the size clears the canvas, also when it stays the same.
			canvas.width = width;
			canvas.height = height;
			canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
		});
		return () => (current = false);
	};
</script>

<div class="overflow-hidden {klass}" aria-hidden="true">
	{#if variant === "custom"}
		<div class="custom-art h-full w-full"></div>
	{:else}
		<canvas class="block size-full object-cover object-left-top" {@attach draw(variant, settings.theme === "dark")}></canvas>
	{/if}
</div>
