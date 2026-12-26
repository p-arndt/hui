<script lang="ts">
	// A host wherever one is listed; its colour is the state of the connection.
	import { cn } from "$lib/utils";
	import { asStatus, type Status } from "$lib/status";
	import ServerIcon from "@lucide/svelte/icons/server";

	let { status, class: className }: { status: string | undefined; class?: string } = $props();

	/** Idle hosts stay dim, so only live connections draw the eye. */
	const COLOR: Record<Status, string> = {
		idle: "text-muted-foreground/60",
		connecting: "text-muted-foreground motion-safe:animate-pulse",
		connected: "text-ok",
		lost: "text-bad",
		reconnecting: "text-warn motion-safe:animate-pulse",
	};
</script>

<ServerIcon class={cn("size-3.5 shrink-0 transition-colors duration-500", COLOR[asStatus(status)], className)} aria-hidden="true" />
