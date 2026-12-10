<script lang="ts">
	import { onMount } from "svelte";
	import { toast } from "svelte-sonner";
	import * as Resizable from "$lib/components/ui/resizable";
	import * as Tooltip from "$lib/components/ui/tooltip";
	import { Toaster } from "$lib/components/ui/sonner";
	import BackdropArt from "$lib/components/BackdropArt.svelte";
	import ConfirmDialog from "$lib/components/common/ConfirmDialog.svelte";
	import HostList from "$lib/components/hosts/HostList.svelte";
	import HostDialog from "$lib/components/hosts/HostDialog.svelte";
	import Terminal from "$lib/components/terminal/Terminal.svelte";
	import FileBrowser from "$lib/components/files/FileBrowser.svelte";
	import CommandPalette from "$lib/components/palette/CommandPalette.svelte";
	import SettingsDialog from "$lib/components/settings/SettingsDialog.svelte";
	import TunnelsDialog from "$lib/components/tunnels/TunnelsDialog.svelte";
	import AuthPromptDialog from "$lib/components/auth/AuthPromptDialog.svelte";
	import HostKeyDialog from "$lib/components/auth/HostKeyDialog.svelte";
	import TopBar from "$lib/components/workspace/TopBar.svelte";
	import TabBar from "$lib/components/workspace/TabBar.svelte";
	import StatusBar from "$lib/components/workspace/StatusBar.svelte";
	import EmptyState from "$lib/components/workspace/EmptyState.svelte";
	import { appearance } from "$lib/state/appearance.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { fly, fade } from "svelte/transition";
	import { flip } from "svelte/animate";
	import { prefersReducedMotion } from "svelte/motion";
	import { keys } from "$lib/keys.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import LeaderMenu from "$lib/components/workspace/LeaderMenu.svelte";

	$effect(() => {
		appearance.apply(document.documentElement);
		settings.apply(document.documentElement);
	});

	onMount(() => ws.init());
	onMount(() => updater.start());

	// The sidebar pane follows ws.sidebarOpen; dragging it closed writes back through onCollapse.
	let sidebarPane = $state<ReturnType<typeof Resizable.Pane> | null>(null);

	$effect(() => {
		const open = ws.sidebarOpen;
		const pane = sidebarPane;
		if (!pane) return;
		if (open && pane.isCollapsed()) pane.expand();
		else if (!open && !pane.isCollapsed()) pane.collapse();
	});

	function newShell() {
		const alias = ws.currentAlias;
		if (alias) void ws.openShell(alias);
		else toast.info("Select a host first");
	}

	function filesForCurrent() {
		const alias = ws.currentAlias;
		// From a shell, the files open at the directory it is standing in (OSC 7), as Ctrl+O f does.
		if (alias) void ws.openFiles(alias, ws.active?.kind === "shell" ? ws.active.cwd : undefined);
		else toast.info("Select a host first");
	}

	function jumpTo(n: number) {
		const tab = n === 9 ? ws.tabs.at(-1) : ws.tabs[n - 1];
		if (tab) ws.activate(tab.id);
	}

	/**
	 * Global shortcuts. Ctrl combos always win, including inside terminals (which forward
	 * Ctrl+Shift combos to the window); Alt+digit jumps to a tab.
	 */
	// The leader and double-Esc must see keys before xterm does: capture phase on window.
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

	function onKey(e: KeyboardEvent) {
		if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
			e.preventDefault();
			jumpTo(Number(e.key));
			return;
		}
		if (!e.ctrlKey || e.altKey || e.metaKey) return;

		const key = e.key.toLowerCase();
		if (key === "tab") {
			e.preventDefault();
			ws.cycle(e.shiftKey ? -1 : 1);
		} else if (e.shiftKey && (key === "p" || key === "k")) {
			e.preventDefault();
			ws.paletteOpen = true;
		} else if (e.shiftKey && key === "t") {
			e.preventDefault();
			newShell();
		} else if (e.shiftKey && key === "w") {
			e.preventDefault();
			if (ws.activeTab) ws.closeTab(ws.activeTab);
		} else if (e.shiftKey && key === "f") {
			e.preventDefault();
			filesForCurrent();
		} else if (e.shiftKey && key === "r") {
			e.preventDefault();
			if (ws.currentAlias) void ws.reconnect(ws.currentAlias);
		} else if (e.shiftKey && key === "b") {
			e.preventDefault();
			ws.sidebarOpen = !ws.sidebarOpen;
		} else if (!e.shiftKey && key === ",") {
			e.preventDefault();
			ws.settingsOpen = true;
		}
	}

	const reduce = $derived(prefersReducedMotion.current);
</script>

<svelte:window onkeydown={onKey} oncontextmenu={blockNativeMenu} />

<Tooltip.Provider delayDuration={400}>
	<div class="relative isolate flex h-screen w-screen flex-col overflow-hidden bg-chrome text-sm text-foreground">
		{#if appearance.background !== "none"}
			<!-- The art twice: crisp behind the title bar and sidebar, and huge and blurred behind the
			     whole window, so its light runs on under the panels instead of stopping at an edge. -->
			<div class="backdrop pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
				<BackdropArt
					variant={appearance.background}
					class="ambient-art absolute top-0 left-0 h-[640px] w-[1100px]"
				/>
				<div class="ambient-glow absolute -right-16 -bottom-52 h-[600px] w-[900px]"></div>
				<BackdropArt
					variant={appearance.background}
					class="header-art absolute top-0 left-0 h-[440px] max-h-[65%] w-[560px]"
				/>
			</div>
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
					class="flex flex-col overflow-hidden"
				>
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
						<TabBar />
						<div class="relative min-h-0 flex-1">
							<!-- Inactive tabs stay mounted so terminals keep their scrollback and file views keep their place. -->
							{#each ws.tabs as tab (tab.id)}
								<div
									data-tab-active={ws.activeTab === tab.id ? "" : undefined}
									class="absolute inset-0 {ws.activeTab === tab.id ? '' : 'hidden'}"
									in:fly={{ y: 4, duration: reduce ? 0 : 180 }}
									out:fade={{ duration: reduce ? 0 : 100 }}
									animate:flip={{ duration: reduce ? 0 : 200 }}
								>
									{#if tab.kind === "files"}
										<FileBrowser {tab} active={ws.activeTab === tab.id} />
									{:else}
										<Terminal {tab} active={ws.activeTab === tab.id} />
									{/if}
								</div>
							{/each}
						</div>
					{:else}
						<EmptyState />
					{/if}
				</Resizable.Pane>
			</Resizable.PaneGroup>
		</div>

		<StatusBar />
		<LeaderMenu />
	</div>

	<HostDialog />
	<CommandPalette />
	<SettingsDialog />
	<TunnelsDialog />
	<AuthPromptDialog />
	<HostKeyDialog />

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

	<Toaster position="bottom-right" />
</Tooltip.Provider>
