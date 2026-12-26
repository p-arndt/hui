<script lang="ts">
	import { fade } from "svelte/transition";
	import { focusContent, keys } from "$lib/keys.svelte";
	import { Window } from "@wailsio/runtime";
	import PanelLeftIcon from "@lucide/svelte/icons/panel-left";
	import Settings2Icon from "@lucide/svelte/icons/settings-2";
	import SearchIcon from "@lucide/svelte/icons/search";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import ArrowDownToLineIcon from "@lucide/svelte/icons/arrow-down-to-line";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import { Kbd } from "$lib/components/ui/kbd";
	import Hare from "$lib/components/common/Hare.svelte";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import WindowControls from "$lib/components/common/WindowControls.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import { whatsNew } from "$lib/state/whats-new.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { asStatus } from "$lib/status";
	import UpdateButton from "./UpdateButton.svelte";

	/** macOS gets native traffic lights in the left inset; elsewhere we draw window controls. */
	const mac = typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");

	/** Double-click on the bar's empty area toggles maximise, like a native title bar. */
	function onBarDblClick(e: MouseEvent) {
		if ((e.target as HTMLElement).closest("button,input,a,[role=button]")) return;
		void Window.ToggleMaximise();
	}

	const ITEM = "h-8 gap-2.5 [&_svg]:text-muted-foreground";

	/** Where the open tab is. Without one you are nowhere yet, whatever the list has selected. */
	const alias = $derived(ws.active?.alias);
	const status = $derived(asStatus(alias ? ws.statuses[alias] : undefined));
	const trouble = $derived({ connected: "", connecting: "Connecting…", lost: "Connection lost", reconnecting: "Reconnecting…", idle: "Not connected" }[status]);
</script>

<!-- On macOS as high as the system's own toolbar: the traffic lights sit 26px from the top, and so does
     everything in here (main.go sets the same height for the drag area). Both sides take the same
     width, which keeps the search in the middle of the window. -->
<header
	class={["flex shrink-0 items-center gap-3 select-none [--wails-draggable:drag]", mac ? "h-13 px-2" : "h-11"]}
	ondblclick={onBarDblClick}
	role="presentation"
>
	<div class="flex min-w-0 flex-1 basis-0 items-center gap-1.5">
		<!-- Room for the native traffic lights. A box, not padding, which would come on top of the side's share. -->
		<div class={["shrink-0", mac ? "w-[73px]" : "w-0.5"]} aria-hidden="true"></div>
		<IconButton
			size="icon"
			label={ws.sidebarOpen ? "Hide sidebar" : "Show sidebar"}
			shortcut={keys.label("layout.sidebar")}
			class="[--wails-draggable:no-drag] hover:bg-foreground/8 aria-expanded:bg-transparent aria-expanded:text-foreground aria-expanded:hover:bg-foreground/8"
			aria-expanded={ws.sidebarOpen}
			aria-controls="sidebar"
			onclick={() => (ws.sidebarOpen = !ws.sidebarOpen)}
		>
			<PanelLeftIcon />
		</IconButton>

		<!-- The app's own menu. The chevron says that there is one. -->
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<button
						{...props}
						type="button"
						aria-label="hui menu"
						class="group/brand flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-foreground/7 pr-1.5 pl-2 transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:bg-foreground/12 aria-expanded:bg-foreground/12"
					>
						<Hare
							class="w-[21px] transition-[translate,rotate] duration-200 ease-out motion-safe:group-hover/brand:-translate-y-[1.5px] motion-safe:group-hover/brand:-rotate-6 motion-safe:group-aria-expanded/brand:-translate-y-[1.5px] motion-safe:group-aria-expanded/brand:-rotate-6"
						/>
						<span class="text-[13.5px] leading-none font-semibold tracking-[-0.01em]">hui</span>
						<ChevronDownIcon
							class="-ml-0.5 size-3 text-foreground/50 transition-colors duration-(--dur-micro) group-hover/brand:text-foreground/80 group-aria-expanded/brand:text-foreground/80"
						/>
					</button>
				{/snippet}
			</DropdownMenu.Trigger>
			<!-- The keyboard goes back to the terminal or list, not to a button up here. -->
			<DropdownMenu.Content
				class="w-56"
				sideOffset={8}
				onCloseAutoFocus={(e) => {
					e.preventDefault();
					focusContent();
				}}
			>
				<DropdownMenu.Item class={ITEM} onSelect={() => (whatsNew.open = true)}>
					<SparklesIcon />
					What's new
					{#if updater.version && !updater.isDev}<DropdownMenu.Shortcut>{updater.version}</DropdownMenu.Shortcut>{/if}
				</DropdownMenu.Item>
				<DropdownMenu.Item class={ITEM} onSelect={() => void updater.checkForUpdates()}>
					<ArrowDownToLineIcon />
					Check for updates
				</DropdownMenu.Item>
				<DropdownMenu.Item class={ITEM} onSelect={() => (ws.settingsOpen = true)}>
					<Settings2Icon />
					Settings
					{#if keys.label("app.settings")}<DropdownMenu.Shortcut>{keys.label("app.settings")}</DropdownMenu.Shortcut>{/if}
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>

		<!-- Where you are: plain text, because there is nothing to click. The path truncates from the left so
		     its deepest part stays visible. A working connection goes without saying; anything else is said. -->
		{#if alias}
			<div class="ml-1.5 flex min-w-0 items-baseline gap-2 text-[13px] leading-4 max-[900px]:hidden" in:fade={{ duration: 150 }}>
				<span class="min-w-16 truncate font-medium text-foreground">{alias}</span>
				{#if ws.where}
					<span class="min-w-0 truncate text-left text-foreground/70 [direction:rtl] max-[1100px]:hidden" title={ws.where}>
						<bdo dir="ltr">{ws.where}</bdo>
					</span>
				{/if}
				{#if trouble}<span class={["shrink-0", status === "lost" ? "text-bad" : "text-foreground/70"]}>{trouble}</span>{/if}
			</div>
		{/if}
	</div>

	<button
		type="button"
		class="flex h-8 w-[420px] max-w-[36%] min-w-40 shrink items-center gap-2 rounded-lg bg-foreground/5 px-2.5 text-[13px] text-muted-foreground/80 transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:bg-foreground/8"
		onclick={() => (ws.paletteOpen = true)}
	>
		<SearchIcon class="size-3.5 shrink-0" />
		<span class="truncate">Search hosts and actions…</span>
		{#if keys.label("app.palette")}<Kbd class="ml-auto">{keys.label("app.palette")}</Kbd>{/if}
	</button>

	<div class="flex flex-1 basis-0 items-center justify-end gap-2">
		<UpdateButton />
		<IconButton
			size="icon"
			label="Settings"
			shortcut={keys.label("app.settings")}
			class="[--wails-draggable:no-drag] hover:bg-foreground/8"
			onclick={() => (ws.settingsOpen = true)}
		>
			<Settings2Icon />
		</IconButton>

		{#if !mac}<WindowControls />{/if}
	</div>
</header>
