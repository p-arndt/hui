<script lang="ts">
	import { onMount, untrack } from "svelte";
	import * as Resizable from "$lib/components/ui/resizable";
	import * as Tooltip from "$lib/components/ui/tooltip";
	import { Toaster } from "$lib/components/ui/sonner";
	import { fade } from "svelte/transition";
	import BackdropArt from "$lib/components/BackdropArt.svelte";
	import AmbientArt from "$lib/components/art/AmbientArt.svelte";
	import ConfirmDialog from "$lib/components/common/ConfirmDialog.svelte";
	import HostList from "$lib/components/hosts/HostList.svelte";
	import HostDialog from "$lib/components/hosts/HostDialog.svelte";
	import CommandPalette from "$lib/components/palette/CommandPalette.svelte";
	import Lazy from "$lib/components/common/Lazy.svelte";
	import AuthPromptDialog from "$lib/components/auth/AuthPromptDialog.svelte";
	import HostKeyDialog from "$lib/components/auth/HostKeyDialog.svelte";
	import TopBar from "$lib/components/workspace/TopBar.svelte";
	import GroupArea from "$lib/components/workspace/GroupArea.svelte";
	import StatusBar from "$lib/components/workspace/StatusBar.svelte";
	import EmptyState from "$lib/components/workspace/EmptyState.svelte";
	import { appearance } from "$lib/state/appearance.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { keys } from "$lib/keys.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import { keybindings } from "$lib/state/keybindings.svelte";
	import { settingsFile } from "$lib/state/settings-file.svelte";
	import { startDesktop } from "$lib/state/desktop.svelte";
	import { whatsNew } from "$lib/state/whats-new.svelte";
	import LeaderMenu from "$lib/components/workspace/LeaderMenu.svelte";
	import { bunny } from "$lib/state/bunny.svelte";
	import Drift from "$lib/components/season/Drift.svelte";
	import Playground from "$lib/components/season/Playground.svelte";
	import Flyby from "$lib/components/season/Flyby.svelte";
	import { season } from "$lib/state/season.svelte";

	$effect(() => {
		appearance.apply(document.documentElement);
		settings.apply(document.documentElement);
	});

	onMount(() => ws.init());
	onMount(() => updater.start());
	onMount(() => season.start());
	onMount(() => void keybindings.init());
	// The window waits for settings.json (or its wait limit) so the first frame has the saved theme and photo.
	onMount(() => void settingsFile.init());

	let desktopStarted = false;
	$effect(() => {
		if (desktopStarted || !settingsFile.ready || !ws.hostsLoaded) return;
		desktopStarted = true;
		untrack(() => void startDesktop());
	});

	let greeted = false;
	$effect(() => {
		if (greeted || !settingsFile.ready || !updater.version) return;
		greeted = true;
		untrack(() => whatsNew.greet(updater.version, settingsFile.content !== "", settings.showWhatsNew));
	});

	// The sidebar pane follows ws.sidebarOpen; dragging it closed writes back through onCollapse.
	let sidebarPane = $state<ReturnType<typeof Resizable.Pane> | null>(null);

	$effect(() => {
		const open = ws.sidebarOpen;
		const pane = sidebarPane;
		if (!pane) return;
		if (open && pane.isCollapsed()) pane.expand();
		else if (!open && !pane.isCollapsed()) pane.collapse();
	});

	/** Alt+digit: the focused group's tabs, 9 is the last one. */
	function jumpTo(n: number) {
		const list = ws.groupTabs(ws.focusedId);
		const tab = n === 9 ? list.at(-1) : list[n - 1];
		if (tab) ws.activate(tab.id);
	}

	// Every rebindable shortcut, the leader and double Esc are matched in keys.handle, in the
	// capture phase, so they work inside a terminal too (xterm never sees what the app takes).
	onMount(() => {
		window.addEventListener("keydown", keys.handle, { capture: true });
		return () => window.removeEventListener("keydown", keys.handle, { capture: true });
	});

	// WebView2 would show the browser's own menu (Back, Reload, Inspect) on any right-click that
	// no component claimed. Only real text fields keep it, for cut/copy/paste; the terminal's
	// hidden textarea does not (Ctrl+Shift+C/V there).
	function blockNativeMenu(e: MouseEvent) {
		const t = e.target as HTMLElement | null;
		const field = t?.closest("input, textarea, [contenteditable='true']");
		if (field && !field.classList.contains("xterm-helper-textarea")) return;
		e.preventDefault();
	}

	/** Alt+1…9 jumps to a tab; fixed, like Ctrl+O 1…9. */
	function onKey(e: KeyboardEvent) {
		if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
			e.preventDefault();
			jumpTo(Number(e.key));
		}
	}

</script>

<svelte:window onkeydown={onKey} oncontextmenu={blockNativeMenu} />

<Tooltip.Provider delayDuration={400}>
	<!-- overflow-clip, not hidden: the art is wider than a small window, and a hidden box can
	     still be scrolled by focus or scrollIntoView (a Select opening did), shifting the app. -->
	{#if settingsFile.ready}
	<div class="app-root relative isolate flex h-screen w-screen flex-col overflow-clip bg-chrome text-sm text-foreground select-none">
		{#if appearance.shownBackground !== "none"}
			<!-- The art twice: crisp behind the title bar and sidebar, and huge and blurred behind the
			     whole window, so its light runs on under the panels instead of stopping at an edge.
			     Its own cursor: the seasonal scene sets one on the root, and inheriting that makes WebKit
			     blur the art again each time the pointer comes over a figure. -->
			{#key appearance.shownBackground}
			<div class="backdrop pointer-events-none absolute inset-0 -z-10 cursor-default" aria-hidden="true" transition:fade={{ duration: 250 }}>
				{#if appearance.shownBackground !== "custom"}<AmbientArt variant={appearance.shownBackground} />{/if}
				<BackdropArt
					variant={appearance.shownBackground}
					class="header-art absolute top-0 left-0 h-[440px] max-h-[65%] w-[560px]"
				/>
			</div>
			{/key}
		{/if}

		<TopBar />

		<div class="flex min-h-0 flex-1 pr-2 pb-2">
			<Resizable.PaneGroup direction="horizontal" class="min-h-0 flex-1">
				<Resizable.Pane
					bind:this={sidebarPane}
					id="sidebar"
					order={1}
					defaultSize={22}
					minSize={16}
					maxSize={36}
					collapsible
					collapsedSize={0}
					onCollapse={() => (ws.sidebarOpen = false)}
					onExpand={() => (ws.sidebarOpen = true)}
					inert={!ws.sidebarOpen}
					class="relative isolate flex flex-col overflow-hidden"
				>
					<Drift />
					<HostList />
				</Resizable.Pane>
				<!-- Always mounted and enabled: hiding or disabling it while a drag collapses the
				     sidebar leaves paneforge mid-drag (stuck resize cursor, expand ignored). Collapsed,
				     it sits at the window edge and drags the sidebar back out, as in VS Code. -->
				<Resizable.Handle variant="gap" />

				<Resizable.Pane
					id="main"
					order={2}
					defaultSize={78}
					minSize={30}
					class="glass-card flex min-w-0 flex-col rounded-xl border bg-background shadow-panel"
				>
					{#if ws.tabs.length}
						<!-- Each group has its own bar; bodies stay mounted in one layer, so moving a tab keeps its scrollback. -->
						<GroupArea />
					{:else}
						<EmptyState />
					{/if}
				</Resizable.Pane>
			</Resizable.PaneGroup>
		</div>

		<StatusBar />
		<LeaderMenu />
		<Playground />
		<Flyby />
	</div>
	{/if}

	<HostDialog />
	<CommandPalette />
	<Lazy wanted={ws.settingsOpen} load={() => import("$lib/components/settings/SettingsDialog.svelte")} />
	<AuthPromptDialog />
	<HostKeyDialog />
	<Lazy wanted={whatsNew.open} load={() => import("$lib/components/workspace/WhatsNew.svelte")} />

	<ConfirmDialog
		open={ws.confirmDelete !== null}
		title="Delete host {ws.confirmDelete ?? ''}?"
		oncancel={() => (ws.confirmDelete = null)}
		onconfirm={() => {
			const alias = ws.confirmDelete;
			ws.confirmDelete = null;
			if (alias) void ws.deleteHost(alias);
		}}
	>
		It is removed from ~/.ssh/hop.config. Open shells and tunnels on it are not affected until they close.
	</ConfirmDialog>

	<Toaster position="bottom-right" offset={40} />

	{#if bunny.out}
		{#await import("$lib/components/easter/Bunny.svelte") then { default: Bunny }}<Bunny />{/await}
	{/if}
</Tooltip.Provider>
