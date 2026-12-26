<script lang="ts">
	// The highlight behind the picked row of a vertical list; it glides there instead of jumping. The list
	// is relative, its rows are h-9 with gap-0.5 between them.
	let { index }: { index: number } = $props();

	const ROW = 38;
</script>

<span
	class="absolute inset-x-0 top-0 h-9 rounded-[10px] bg-white/60 shadow-(--shadow-raise) transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-white/10"
	style:transform="translateY({index * ROW}px)"
	aria-hidden="true"
></span>
