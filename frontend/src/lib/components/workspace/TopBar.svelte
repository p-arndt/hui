<script lang="ts">
	import { fade } from "svelte/transition";
	import { keys } from "$lib/keys.svelte";
	import { Window } from "@wailsio/runtime";
	import PanelLeftIcon from "@lucide/svelte/icons/panel-left";
	import Settings2Icon from "@lucide/svelte/icons/settings-2";
	import SearchIcon from "@lucide/svelte/icons/search";
	import { Kbd } from "$lib/components/ui/kbd";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import WindowControls from "$lib/components/common/WindowControls.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import { whatsNew } from "$lib/state/whats-new.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import UpdateButton from "./UpdateButton.svelte";

	/** macOS gets native traffic lights in the left inset; elsewhere we draw window controls. */
	const mac = typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");

	/** Double-click on the bar's empty area toggles maximise, like a native title bar. */
	function onBarDblClick(e: MouseEvent) {
		if ((e.target as HTMLElement).closest("button,input,a,[role=button]")) return;
		void Window.ToggleMaximise();
	}

	const alias = $derived(ws.currentAlias);
</script>

<header
	class="flex h-11 shrink-0 items-center gap-2 pl-3 select-none [--wails-draggable:drag]"
	ondblclick={onBarDblClick}
	role="presentation"
>
	{#if mac}
		<!-- Room for the native traffic lights. -->
		<div class="w-[72px] shrink-0" aria-hidden="true"></div>
	{/if}

	<IconButton
		label={ws.sidebarOpen ? "Hide sidebar" : "Show sidebar"}
		shortcut={keys.label("layout.sidebar")}
		class="[--wails-draggable:no-drag] aria-expanded:text-foreground"
		aria-expanded={ws.sidebarOpen}
		aria-controls="sidebar"
		onclick={() => (ws.sidebarOpen = !ws.sidebarOpen)}
	>
		<PanelLeftIcon />
	</IconButton>

	<div class="flex min-w-0 flex-1 basis-0 items-center gap-2.5">
		<button
			type="button"
			class="group/brand flex h-7 shrink-0 items-baseline gap-1.5 rounded-lg px-1.5 leading-7 [--wails-draggable:no-drag]"
			title="What's new"
			onclick={() => (whatsNew.open = true)}
		>
			<span class="text-[15px] font-semibold tracking-[-0.02em]">hui</span>
			{#if updater.version && !alias}
				<span class="text-xs text-muted-foreground transition-colors duration-(--dur-micro) group-hover/brand:text-foreground">
					{updater.isDev ? "dev" : updater.version}
				</span>
			{/if}
		</button>

		<!-- Where you are. The path truncates from the left so its deepest part stays visible. -->
		<nav aria-label="Location" class="flex min-w-0 text-[13px]">
			{#if alias}
				<div class="flex h-7 min-w-0 items-center gap-2 rounded-lg bg-foreground/6 pr-3 pl-2.5" in:fade={{ duration: 150 }}>
					<StatusDot status={ws.statuses[alias]} class="ring-3 ring-current/20" />
					<span class="shrink-0 truncate font-medium text-foreground">{alias}</span>
					{#if ws.active}
						<span class="min-w-0 truncate text-left text-muted-foreground [direction:rtl]" title={ws.where}>
							<bdo dir="ltr">{ws.where || ws.active.kind}</bdo>
						</span>
					{/if}
				</div>
			{/if}
		</nav>
	</div>

	<UpdateButton />

	<button
		type="button"
		class="flex h-8 w-[420px] max-w-[40%] min-w-40 shrink items-center gap-2 rounded-lg bg-foreground/5 px-2.5 text-[13px] text-muted-foreground/80 transition-colors duration-(--dur-micro) [--wails-draggable:no-drag] hover:bg-hover"
		onclick={() => (ws.paletteOpen = true)}
	>
		<SearchIcon class="size-3.5 shrink-0" />
		<span class="truncate">Search hosts and actions…</span>
		{#if keys.label("app.palette")}<Kbd class="ml-auto">{keys.label("app.palette")}</Kbd>{/if}
	</button>

	<IconButton
		label="Settings"
		shortcut={keys.label("app.settings")}
		class="[--wails-draggable:no-drag]"
		onclick={() => (ws.settingsOpen = true)}
	>
		<Settings2Icon />
	</IconButton>

	{#if mac}
		<div class="w-2 shrink-0" aria-hidden="true"></div>
	{:else}
		<WindowControls />
	{/if}
</header>
