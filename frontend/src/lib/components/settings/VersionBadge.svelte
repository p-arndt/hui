<script lang="ts">
	// The running version in Settings → About. Tapping it five times in quick succession lets
	// the bunny out (see $lib/state/bunny.svelte.ts).
	import { Button } from "$lib/components/ui/button";
	import { updater } from "$lib/state/updater.svelte";
	import { bunny } from "$lib/state/bunny.svelte";

	/** Taps further apart than this start counting again. */
	const TAP_GAP_MS = 450;
	const TAPS = 5;

	let taps = 0;
	let lastTap = 0;

	function tap(): void {
		const now = Date.now();
		taps = now - lastTap < TAP_GAP_MS ? taps + 1 : 1;
		lastTap = now;
		if (taps < TAPS) return;
		taps = 0;
		bunny.release();
	}
</script>

<Button
	variant="ghost"
	size="sm"
	class="version-badge measured font-mono text-xs text-muted-foreground select-none"
	title="hui {updater.version}"
	onclick={tap}
>
	{updater.version || "…"}
</Button>
