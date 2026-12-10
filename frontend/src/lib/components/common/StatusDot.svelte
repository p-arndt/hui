<script lang="ts">
	import { cn } from "$lib/utils";
	import { STATUS_TEXT, asStatus } from "$lib/status";

	let { status, class: className }: { status: string | undefined; class?: string } = $props();
</script>

<span
	class={cn("size-1.5 shrink-0 rounded-full bg-current", STATUS_TEXT[asStatus(status)], className)}
	aria-hidden="true"
></span>
