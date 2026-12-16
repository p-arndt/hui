<script lang="ts">
	import { ConnStatus, type Host } from "$bindings/hui/services/index";
	import SearchIcon from "@lucide/svelte/icons/search";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
	import NetworkIcon from "@lucide/svelte/icons/network";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import DownloadIcon from "@lucide/svelte/icons/download";
	import SettingsIcon from "@lucide/svelte/icons/settings";
	import PanelLeftIcon from "@lucide/svelte/icons/panel-left";
	import XIcon from "@lucide/svelte/icons/x";
	import UnplugIcon from "@lucide/svelte/icons/unplug";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import SunMoonIcon from "@lucide/svelte/icons/sun-moon";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import ArrowDownToLineIcon from "@lucide/svelte/icons/arrow-down-to-line";
	import { updater } from "$lib/state/updater.svelte";
	import { agent } from "$lib/state/agent.svelte";
	import BotIcon from "@lucide/svelte/icons/bot";
	import OctagonXIcon from "@lucide/svelte/icons/octagon-x";
	import ActivityIcon from "@lucide/svelte/icons/activity";
	import * as Dialog from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Kbd } from "$lib/components/ui/kbd";
	import { keys } from "$lib/keys.svelte";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { addressOf } from "$lib/status";
	import { ws, type TabKind } from "$lib/state/workspace.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import { fuzzyFilter } from "$lib/fuzzy";
	import { groupByKind } from "$lib/palette";

	interface Item {
		key: string;
		kind: "Hosts" | "Tabs" | "Actions";
		label: string;
		detail?: string;
		/** What Enter does, shown on the selected row. */
		hint?: string;
		/** Keybinding id: the row shows the shortcut that runs the same action. */
		keyId?: string;
		icon: typeof SearchIcon;
		/** Hosts: a status dot for the connection state. */
		status?: string;
		run: () => void | Promise<void>;
	}

	const MAX_ITEMS = 60;
	/** Without a query only the most relevant hosts show; typing reaches the rest. */
	const EMPTY_HOST_LIMIT = 8;

	const GROUP_TITLES: Record<Item["kind"], string> = {
		Hosts: "Hosts",
		Tabs: "Open tabs",
		Actions: "Actions",
	};

	/** Palette actions that already have a keybinding; the row shows its current shortcut. */
const ACTION_KEY_IDS: Partial<Record<string, string>> = {
	settings: "app.settings",
	sidebar: "layout.sidebar",
	"shell-here": "tab.new-shell",
	"files-here": "tab.files",
	"close-tab": "tab.close",
	disconnect: "host.disconnect",
	reconnect: "host.reconnect",
	"agent-kill": "agent.kill",
};

const TAB_ICONS: Record<TabKind, typeof SearchIcon> = {
		shell: SquareTerminalIcon,
		files: FolderOpenIcon,
		editor: FileTextIcon,
	};

	let query = $state("");
	let selected = $state(0);
	let list = $state<HTMLElement | null>(null);
	/** The highlight bar; it slides between rows instead of jumping. */
	let indicator = $state({ top: 0, height: 0, on: false });

	/** Focus before the palette opened, restored on Escape or a click outside. */
	let previousFocus: HTMLElement | null = null;
	/** An action was chosen: it owns focus from here on. */
	let chosen = false;

	// Runs before the palette mounts, so the element that had focus is still the active one.
	$effect.pre(() => {
		if (!ws.paletteOpen) return;
		previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		chosen = false;
		query = "";
	});

	const items = $derived.by(() => {
		const hostItems: Item[] = [];
		const secondary: Item[] = [];
		const tabItems: Item[] = [];
		const actions: Item[] = [];

		// Connected first, then pinned, then the most used.
		const rank = (h: Host) =>
			(ws.statuses[h.alias] === ConnStatus.StatusConnected ? 0 : 1) * 2 + (h.pinned ? 0 : 1);
		const hosts = [...ws.hosts].sort(
			(a, b) => rank(a) - rank(b) || (b.visits ?? 0) - (a.visits ?? 0) || a.alias.localeCompare(b.alias),
		);

		for (const h of hosts) {
			const alias = h.alias;
			const who = addressOf(h, false);
			hostItems.push({
				key: `shell:${alias}`,
				kind: "Hosts",
				label: `Open shell on ${alias}`,
				detail: who,
				hint: "Open",
				icon: SquareTerminalIcon,
				status: ws.statuses[alias],
				run: () => ws.openShell(alias),
			});
			secondary.push(
				{
					key: `files:${alias}`,
					kind: "Hosts",
					label: `Files on ${alias}`,
					detail: who,
					hint: "Open",
					icon: FolderOpenIcon,
					run: () => ws.openFiles(alias),
				},
				{
					key: `tunnels:${alias}`,
					kind: "Hosts",
					label: `Tunnels on ${alias}`,
					detail: who,
					hint: "Open",
					icon: NetworkIcon,
					run: () => {
						ws.tunnelsFor = alias;
					},
				},
				{
					key: `edit:${alias}`,
					kind: "Hosts",
					label: `Edit ${alias}`,
					detail: who,
					hint: "Edit",
					icon: PencilIcon,
					run: () => ws.editHost(h),
				},
			);
		}

		for (const t of ws.tabs) {
			tabItems.push({
				key: `tab:${t.id}`,
				kind: "Tabs",
				label: t.title,
				detail: t.alias,
				hint: "Switch",
				icon: TAB_ICONS[t.kind],
				run: () => ws.activate(t.id),
			});
		}

		const action = (key: string, label: string, icon: typeof SearchIcon, run: () => void, detail?: string) =>
			actions.push({ key: `action:${key}`, kind: "Actions", label, detail, hint: "Run", icon, run, keyId: ACTION_KEY_IDS[key] });

		action("new-host", "New host", PlusIcon, () => ws.editHost(null));
		action("import", "Import ~/.ssh/config", DownloadIcon, () => void ws.importConfig());
		action("settings", "Settings", SettingsIcon, () => {
			ws.settingsOpen = true;
		});
		action("agent-settings", "Agent: Settings", BotIcon, () => agent.openSettings());
		action("agent-activity", "Agent: Activity", ActivityIcon, () => {
			agent.activityOpen = true;
		});
		// Always offered, even if the state looks off: a stale state must not hide the kill switch.
		action("agent-kill", "Agent: Kill switch", OctagonXIcon, () => void agent.kill(), "disconnect every agent, turn it off");
		action("updates", "Check for updates", ArrowDownToLineIcon, () => void updater.checkForUpdates());
		action("sidebar", "Toggle sidebar", PanelLeftIcon, () => {
			ws.sidebarOpen = !ws.sidebarOpen;
		});

		// Host-bound actions follow the host of the active tab, or the selected host.
		const cur = ws.activeHost;
		const active = ws.active;
		if (cur) {
			const alias = cur.alias;
			const dir =
				active?.kind === "files" ? active.path : active?.kind === "shell" ? active.cwd : undefined;
			action("shell-here", "New shell here", SquareTerminalIcon, () => void ws.openShell(alias, dir), alias);
			action("files-here", "Open files here", FolderOpenIcon, () => void ws.openFiles(alias, dir), alias);
			const status = ws.statuses[alias];
			if (status === ConnStatus.StatusConnected) {
				action("disconnect", `Disconnect ${alias}`, UnplugIcon, () => void ws.disconnect(alias));
			} else if (ws.tabs.some((t) => t.alias === alias && t.exited && t.kind !== "files")) {
				action("reconnect", `Reconnect ${alias}`, RotateCwIcon, () => void ws.reconnect(alias));
			}
		}
		if (active) {
			action("close-tab", "Close tab", XIcon, () => ws.closeTab(active.id), active.title);
		}
		const nextTheme = settings.theme === "dark" ? "light" : "dark";
		action("theme", `Theme: switch to ${nextTheme}`, SunMoonIcon, () => settings.set({ theme: nextTheme }));

		return { hostItems, secondary, tabItems, actions };
	});

	const results = $derived.by(() => {
		const q = query.trim();
		const { hostItems, secondary, tabItems, actions } = items;
		if (!q) {
			return groupByKind([...hostItems.slice(0, EMPTY_HOST_LIMIT), ...tabItems, ...actions]).slice(0, MAX_ITEMS);
		}
		const all = [...hostItems, ...secondary, ...tabItems, ...actions];
		return groupByKind(
			fuzzyFilter(all, q, (i) => `${i.label} ${i.detail ?? ""}`).slice(0, MAX_ITEMS),
		);
	});

	// Keeps the highlight bar on the selected row and scrolls it into view.
	$effect(() => {
		void results;
		const i = selected;
		const el = list?.querySelector<HTMLElement>(`[data-index="${i}"]`);
		if (!el) {
			indicator = { top: 0, height: 0, on: false };
			return;
		}
		indicator = { top: el.offsetTop, height: el.offsetHeight, on: true };
		el.scrollIntoView({ block: "nearest" });
	});

	function close() {
		ws.paletteOpen = false;
	}

	function choose(item: Item | undefined) {
		if (!item) return;
		chosen = true;
		close();
		void item.run();
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === "ArrowDown" || (e.ctrlKey && (e.key === "n" || e.key === "j"))) {
			e.preventDefault();
			selected = Math.min(selected + 1, results.length - 1);
		} else if (e.key === "ArrowUp" || (e.ctrlKey && (e.key === "p" || e.key === "k"))) {
			e.preventDefault();
			selected = Math.max(selected - 1, 0);
		} else if (e.key === "Enter") {
			e.preventDefault();
			choose(results[selected]);
		}
	}

	function restoreFocus(e: Event) {
		e.preventDefault();
		if (!chosen && previousFocus?.isConnected) previousFocus.focus();
	}
</script>

<Dialog.Root
	open={ws.paletteOpen}
	onOpenChange={(o) => {
		ws.paletteOpen = o;
	}}
>
	<Dialog.Content
		class="palette top-[18vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[640px]"
		showCloseButton={false}
		onCloseAutoFocus={restoreFocus}
	>
		<Dialog.Title class="sr-only">Command palette</Dialog.Title>
		<div class="relative flex items-center gap-3 px-4 after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-foreground/[0.06]">
			<SearchIcon class="size-4 shrink-0 text-muted-foreground" />
			<!-- svelte-ignore a11y_autofocus -->
			<input
				bind:value={query}
				autofocus
				data-palette-input
				aria-label="Search"
				placeholder="Search hosts, tabs and actions…"
				spellcheck="false"
				autocomplete="off"
				class="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
				oninput={() => (selected = 0)}
				onkeydown={onKeydown}
			/>
		</div>
		<div
			bind:this={list}
			class="relative max-h-[min(60vh,26rem)] scroll-py-8 overflow-y-auto px-1.5 pb-1.5"
			role="listbox"
			aria-label="Results"
		>
			<div
				aria-hidden="true"
				class={[
					"pointer-events-none absolute inset-x-1.5 z-0 rounded-lg bg-hover transition-[top,height,opacity] duration-(--dur-micro) ease-(--ease-out)",
					!indicator.on && "opacity-0",
				]}
				style="top: {indicator.top}px; height: {indicator.height}px"
			></div>
			{#each results as item, index (item.key)}
				{@const Icon = item.icon}
				{@const active = index === selected}
				{#if index === 0 || results[index - 1].kind !== item.kind}
					<div class="section-label px-2.5 pt-3 pb-1" role="presentation">
						{GROUP_TITLES[item.kind]}
					</div>
				{/if}
				<button
					type="button"
					role="option"
					aria-selected={active}
					data-index={index}
					class="palette-item relative z-10 !bg-transparent flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] {active
						? 'text-foreground'
						: 'text-ink-2'}"
					onmousemove={() => (selected = index)}
					onclick={() => choose(item)}
				>
					{#if item.kind === "Hosts" && item.key.startsWith("shell:")}
						<StatusDot status={item.status} />
					{:else}
						<Icon class="size-4 shrink-0 text-muted-foreground" />
					{/if}
					<span class="min-w-0 shrink truncate">{item.label}</span>
					{#if item.detail}
						<span class="measured min-w-0 flex-1 truncate text-xs text-muted-foreground">{item.detail}</span>
					{:else}
						<span class="flex-1"></span>
					{/if}
					{#if active && item.hint}
						<span class="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
							{item.hint}<Kbd>↵</Kbd>
						</span>
					{/if}
					{#if item.keyId && keys.label(item.keyId)}
						<Kbd class="shrink-0">{keys.label(item.keyId)}</Kbd>
					{/if}
				</button>
			{:else}
				<div class="px-3 py-10 text-center text-[13px] text-muted-foreground">
					<p>Nothing matches “{query}”.</p>
					{#if query}
						<Button variant="ghost" size="sm" class="mt-2" onclick={() => (query = "")}>Clear search</Button>
					{/if}
				</div>
			{/each}
		</div>
		<div class="relative flex items-center gap-4 px-4 py-2 text-xs text-muted-foreground before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-foreground/[0.06]">
			<span class="flex items-center gap-1.5"><Kbd>esc</Kbd> close</span>
		</div>
	</Dialog.Content>
</Dialog.Root>
