<script lang="ts" module>
	export type FolderMenuAt = { name: string; x: number; y: number };
</script>

<script lang="ts">
	// The menu of a folder heading, at the pointer through an invisible trigger.
	import { ws } from "$lib/state/workspace.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import ColorMenu from "$lib/components/common/ColorMenu.svelte";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import RouteIcon from "@lucide/svelte/icons/route";
	import TrashIcon from "@lucide/svelte/icons/trash";

	interface Props {
		open: boolean;
		at: FolderMenuAt | null;
		onrename: (name: string) => void;
		onjump: (name: string) => void;
		/** True when closing must not move the focus back (an inline field or dialog is taking it). */
		keepFocus: () => boolean;
	}
	let { open = $bindable(), at, onrename, onjump, keepFocus }: Props = $props();
</script>

<DropdownMenu.Root bind:open>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<span
				{...props}
				aria-hidden="true"
				tabindex="-1"
				class="pointer-events-none fixed size-px"
				style:left="{at?.x ?? 0}px"
				style:top="{at?.y ?? 0}px"
			></span>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content class="w-44" align="start" onCloseAutoFocus={(e) => keepFocus() && e.preventDefault()}>
		{#if at}
			{@const name = at.name}
			<DropdownMenu.Item onSelect={() => onrename(name)}>
				<PencilIcon />
				Rename
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => onjump(name)}>
				<RouteIcon />
				Jump host…
			</DropdownMenu.Item>
			<ColorMenu value={settings.folderColor[name]} onpick={(c) => settings.setColor("folderColor", name, c)} />
			<DropdownMenu.Item variant="destructive" onSelect={() => void ws.deleteFolder(name)}>
				<TrashIcon />
				Delete folder
			</DropdownMenu.Item>
		{/if}
	</DropdownMenu.Content>
</DropdownMenu.Root>
