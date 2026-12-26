<script lang="ts" module>
	import type { Host } from "$bindings/hui/services/models";
	export type HostMenuAt = { host: Host; x: number; y: number; tab?: string };
</script>

<script lang="ts">
	// One menu for every host row (and open tab in the sidebar): positioned at the pointer through
	// an invisible trigger.
	import { ws } from "$lib/state/workspace.svelte";
	import { tunnels } from "$lib/state/tunnels.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { asStatus } from "$lib/status";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import ColorMenu from "$lib/components/common/ColorMenu.svelte";
	import XIcon from "@lucide/svelte/icons/x";
	import PinIcon from "@lucide/svelte/icons/pin";
	import PinOffIcon from "@lucide/svelte/icons/pin-off";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import FolderTreeIcon from "@lucide/svelte/icons/folder-tree";
	import ContainerIcon from "@lucide/svelte/icons/container";
	import FolderInputIcon from "@lucide/svelte/icons/folder-input";
	import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
	import CodeIcon from "@lucide/svelte/icons/code";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import UnplugIcon from "@lucide/svelte/icons/unplug";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import TrashIcon from "@lucide/svelte/icons/trash";

	interface Props {
		open: boolean;
		at: HostMenuAt | null;
		/** "Move to new folder…": start the inline folder name for this host. */
		onnewfolder: (alias: string) => void;
		/** True when closing must not move the focus back (an inline field is taking it). */
		keepFocus: () => boolean;
	}
	let { open = $bindable(), at, onnewfolder, keepFocus }: Props = $props();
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
	<DropdownMenu.Content class="w-52" align="start" onCloseAutoFocus={(e) => keepFocus() && e.preventDefault()}>
		{#if at}
			{@const h = at.host}
			{@const tab = at.tab}
			{#if tab}
				<DropdownMenu.Item onSelect={() => ws.closeTab(tab)}>
					<XIcon />
					Close tab
				</DropdownMenu.Item>
				<DropdownMenu.Separator />
			{/if}
			<DropdownMenu.Item onSelect={() => void ws.openShell(h.alias)}>
				<SquareTerminalIcon />
				New shell
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => void ws.openFiles(h.alias)}>
				<FolderTreeIcon />
				Open files
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => void ws.openDocker(h.alias)}>
				<ContainerIcon />
				Docker
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => tunnels.show(h.alias)}>
				<ArrowLeftRightIcon />
				Tunnels…
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => void ws.openInVSCode(h.alias)}>
				<CodeIcon />
				Open in VS Code
			</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => ws.editHost(h)}>
				<PencilIcon />
				Edit…
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => void ws.pin(h.alias, !h.pinned)}>
				{#if h.pinned}<PinOffIcon />Unpin{:else}<PinIcon />Pin{/if}
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => onnewfolder(h.alias)}>
				<FolderInputIcon />
				Move to new folder…
			</DropdownMenu.Item>
			<ColorMenu
				value={settings.hostColor[h.alias]}
				inherited={h.group?.trim() ? settings.folderColor[h.group.trim()] : undefined}
				onpick={(c) => settings.setColor("hostColor", h.alias, c)}
			/>
			{#if asStatus(ws.statuses[h.alias]) === "connected"}
				<DropdownMenu.Item onSelect={() => void ws.disconnect(h.alias)}>
					<UnplugIcon />
					Disconnect
				</DropdownMenu.Item>
			{/if}
			{#if ["lost", "reconnecting"].includes(asStatus(ws.statuses[h.alias]))}
				<DropdownMenu.Item onSelect={() => void ws.reconnect(h.alias)}>
					<RotateCwIcon />
					{asStatus(ws.statuses[h.alias]) === "lost" ? "Reconnect" : "Reconnect now"}
				</DropdownMenu.Item>
			{/if}
			{#if asStatus(ws.statuses[h.alias]) === "reconnecting"}
				<DropdownMenu.Item onSelect={() => ws.stopReconnecting(h.alias)}>
					<UnplugIcon />
					Stop reconnecting
				</DropdownMenu.Item>
			{/if}
			<DropdownMenu.Separator />
			<DropdownMenu.Item variant="destructive" onSelect={() => (ws.confirmDelete = h.alias)}>
				<TrashIcon />
				Delete…
			</DropdownMenu.Item>
		{/if}
	</DropdownMenu.Content>
</DropdownMenu.Root>
