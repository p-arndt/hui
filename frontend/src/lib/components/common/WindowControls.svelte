<script lang="ts">
	// Minimise, maximise/restore and close, drawn on Windows and Linux (macOS has traffic lights).
	import { onMount } from "svelte";
	import { Window } from "@wailsio/runtime";
	import MinusIcon from "@lucide/svelte/icons/minus";
	import SquareIcon from "@lucide/svelte/icons/square";
	import CopyIcon from "@lucide/svelte/icons/copy";
	import XIcon from "@lucide/svelte/icons/x";
	import { cn } from "$lib/utils";

	let maximised = $state(false);

	function refresh() {
		Window.IsMaximised()
			.then((v) => (maximised = v))
			.catch(() => {});
	}

	onMount(refresh);

</script>

<svelte:window onresize={refresh} />

{#snippet control(label: string, run: () => unknown, Icon: typeof XIcon, danger = false)}
	<button
		type="button"
		aria-label={label}
		title={label}
		class={cn(
			"flex w-[46px] items-center justify-center text-muted-foreground transition-[background-color,color] duration-(--dur-micro)",
			danger ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-hover hover:text-foreground",
		)}
		onclick={() => void run()}
	>
		<Icon class={cn("size-4", Icon === CopyIcon && "rotate-180")} strokeWidth={1.5} />
	</button>
{/snippet}

<!-- Resizing also covers maximise by double-click on the title bar or by the OS. -->
<div class="ml-1 flex h-11 shrink-0 items-stretch [--wails-draggable:no-drag]">
	{@render control("Minimise", () => Window.Minimise(), MinusIcon)}
	{@render control(maximised ? "Restore" : "Maximise", () => Window.ToggleMaximise(), maximised ? CopyIcon : SquareIcon)}
	{@render control("Close", () => Window.Close(), XIcon, true)}
</div>
