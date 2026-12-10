<script lang="ts">
	import { untrack } from "svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import TabBar from "./TabBar.svelte";
	import { trackGroup } from "./layout.svelte";

	/** One editor group: its tab bar, and an empty area that the tab bodies in the layer sit over. */
	let { groupId }: { groupId: string } = $props();

	let area = $state<HTMLDivElement | null>(null);

	$effect(() => {
		const el = area;
		if (!el) return;
		const id = groupId;
		// trackGroup reads and writes rects; untracked, or this effect would depend on its own output.
		return untrack(() => trackGroup(id, el));
	});
</script>

<!-- A press anywhere in the group, bar included, focuses it. The bodies focus their group themselves. -->
<div
	class="flex h-full min-h-0 min-w-0 flex-col"
	role="presentation"
	onpointerdowncapture={() => ws.focusGroup(groupId)}
>
	<TabBar {groupId} />
	<div bind:this={area} class="relative min-h-0 min-w-0 flex-1"></div>
</div>
