<script lang="ts">
	// The light of one of hui's backgrounds behind the whole window (see ambient.ts).
	import type { Art } from "$lib/appearance";
	import { settings } from "$lib/state/settings.svelte";
	import { AMBIENT, paintAmbient } from "./ambient";
	import { artImage } from "./art-image";

	let { variant }: { variant: Art } = $props();

	/** The old light stays until the new one is ready. */
	const draw = (art: Art, dark: boolean) => (canvas: HTMLCanvasElement) => {
		let current = true;
		void artImage(art, dark).then((image) => current && paintAmbient(canvas, image, dark ? 1.5 : 1.4));
		return () => (current = false);
	};
</script>

<canvas
	width={AMBIENT.width}
	height={AMBIENT.height}
	class="ambient-art absolute top-0 left-0"
	{@attach draw(variant, settings.theme === "dark")}
></canvas>
