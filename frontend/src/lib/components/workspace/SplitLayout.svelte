<script lang="ts">
	import * as Resizable from "$lib/components/ui/resizable";
	import type { LayoutNode } from "$lib/state/workspace.svelte";
	import PaneGroupView from "./PaneGroupView.svelte";
	import SplitLayout from "./SplitLayout.svelte";

	/** Renders the layout tree: a group as its view, a split as nested resizable panes. Recursive. */
	let { node }: { node: LayoutNode } = $props();
</script>

{#if node.kind === "group"}
	<PaneGroupView groupId={node.id} />
{:else}
	<Resizable.PaneGroup direction={node.dir === "row" ? "horizontal" : "vertical"}>
		{#each node.children as child, i (child.id)}
			{#if i > 0}
				<Resizable.Handle />
			{/if}
			<Resizable.Pane order={i + 1} defaultSize={100 / node.children.length} minSize={10}>
				<SplitLayout node={child} />
			</Resizable.Pane>
		{/each}
	</Resizable.PaneGroup>
{/if}
