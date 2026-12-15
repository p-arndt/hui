<script lang="ts">
	// The host sidebar: filter, pinned and grouped hosts in one-line rows. In the "activity"
	// style the open tabs sit on top of the list (OpenTabs).
	import type { Host } from "$bindings/hui/services/models";
	import { flip } from "svelte/animate";
	import { tick } from "svelte";
	import { cn } from "$lib/utils";
	import { ws } from "$lib/state/workspace.svelte";
	import { asStatus } from "$lib/status";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Skeleton } from "$lib/components/ui/skeleton";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import Disclosure from "$lib/components/common/Disclosure.svelte";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { matchHost, runs, targetOf, type Match } from "./match";
	import DownloadIcon from "@lucide/svelte/icons/download";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import SearchIcon from "@lucide/svelte/icons/search";
	import XIcon from "@lucide/svelte/icons/x";
	import PinIcon from "@lucide/svelte/icons/pin";
	import PinOffIcon from "@lucide/svelte/icons/pin-off";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import FolderTreeIcon from "@lucide/svelte/icons/folder-tree";
	import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import UnplugIcon from "@lucide/svelte/icons/unplug";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import TrashIcon from "@lucide/svelte/icons/trash";
	import { focusContent, vimMotion } from "$lib/keys.svelte";
	import { settings, type HostRowField } from "$lib/state/settings.svelte";
	import OpenTabs, { groupOpenTabs } from "./OpenTabs.svelte";

	const COLLAPSE_KEY = "hui.sidebar.collapsed";

	/** Row height of a host row in px (h-8), for the half-page vim motions. */
	const ROW_PX = 32;

	function loadCollapsed(): string[] {
		try {
			const v: unknown = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? "[]");
			return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
		} catch {
			return [];
		}
	}

	let query = $state("");
	let collapsed = $state<string[]>(loadCollapsed());
	let inputEl = $state<HTMLInputElement | null>(null);
	let scrollEl = $state<HTMLDivElement | null>(null);
	let listEl = $state<HTMLDivElement | null>(null);
	let menu = $state<{ host: Host; x: number; y: number; tab?: string } | null>(null);
	let menuOpen = $state(false);

	const q = $derived(query.trim().toLowerCase());
	const filtering = $derived(q.length > 0);

	type Item = { host: Host; hit: number[] };
	type Section = { key: string; title: string; pinned: boolean; items: Item[] };

	const sections = $derived.by<Section[]>(() => {
		const ranked: { host: Host; m: Match }[] = [];
		for (const host of ws.hosts) {
			const m = matchHost(host, q);
			if (m) ranked.push({ host, m });
		}
		ranked.sort((a, b) => a.m.rank - b.m.rank || a.host.alias.localeCompare(b.host.alias));

		const out: Section[] = [];
		const pinned = ranked.filter((r) => r.host.pinned);
		if (pinned.length) {
			out.push({
				key: "pinned",
				title: "Pinned",
				pinned: true,
				items: pinned.map((r) => ({ host: r.host, hit: r.m.alias })),
			});
		}

		const groups = new Map<string, Item[]>();
		for (const r of ranked) {
			if (r.host.pinned) continue;
			const g = (r.host.group ?? "").trim();
			const item = { host: r.host, hit: r.m.alias };
			const list = groups.get(g);
			if (list) list.push(item);
			else groups.set(g, [item]);
		}
		const keys = [...groups.keys()].sort((a, b) => {
			if (a === b) return 0;
			if (a === "") return 1;
			if (b === "") return -1;
			return a.localeCompare(b);
		});
		for (const k of keys) {
			out.push({ key: `g:${k}`, title: k || "Hosts", pinned: false, items: groups.get(k)! });
		}
		return out;
	});

	/** Filtering shows matches even inside collapsed sections. */
	function isCollapsed(key: string): boolean {
		return !filtering && collapsed.includes(key);
	}

	function toggle(key: string) {
		collapsed = collapsed.includes(key) ? collapsed.filter((k) => k !== key) : [...collapsed, key];
		try {
			localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsed));
		} catch {
			/* storage unavailable: collapsing still works for this session */
		}
	}

	/** Rows the keyboard can reach, top to bottom. */
	const visible = $derived(
		sections.flatMap((s) => (isCollapsed(s.key) ? [] : s.items.map((i) => i.host))),
	);

	/** Text for one optional slot of a host row (settings.hostRowSide / hostRowSecond). The
	 *  hostname is left out when it is the alias already. The full user@host:port is the tooltip. */
	function slotText(h: Host, f: HostRowField): string {
		switch (f) {
			case "hostname":
				return h.hostName && h.hostName !== h.alias ? h.hostName : "";
			case "target":
				return targetOf(h);
			case "description":
				return (h.description ?? "").trim();
			case "tags":
				return (h.tags ?? []).join(" · ");
			case "group":
				return (h.group ?? "").trim();
			default:
				return "";
		}
	}

	function scrollToAlias(alias: string) {
		tick().then(() => {
			const el = listEl?.querySelector<HTMLElement>(`[data-alias="${CSS.escape(alias)}"]`);
			el?.scrollIntoView({ block: "nearest" });
		});
	}

	/** The open tab the keyboard cursor is on (activity style); null while it is on a host. */
	let tabCursorId = $state<string | null>(null);
	const openTabIds = $derived(
		settings.sidebarStyle === "activity" ? groupOpenTabs(ws.tabs).flatMap((g) => g.tabs.map((t) => t.id)) : [],
	);
	/** Falls back to the hosts when the tab closes or the open block is hidden. */
	const tabCursor = $derived(tabCursorId && openTabIds.includes(tabCursorId) ? tabCursorId : null);

	type Row = { tab: string } | { alias: string };

	/** Everything j/k walks, top to bottom: the open tabs, then the hosts. */
	const rows = $derived<Row[]>([
		...openTabIds.map((tab) => ({ tab })),
		...visible.map((h) => ({ alias: h.alias })),
	]);

	function goTo(row: Row) {
		if ("tab" in row) {
			tabCursorId = row.tab;
			tick().then(() =>
				scrollEl?.querySelector(`[data-open-tab="${CSS.escape(row.tab)}"]`)?.scrollIntoView({ block: "nearest" }),
			);
		} else {
			tabCursorId = null;
			ws.select(row.alias);
			scrollToAlias(row.alias);
		}
	}

	function move(delta: 1 | -1) {
		if (!rows.length) return;
		const i = tabCursor
			? rows.findIndex((r) => "tab" in r && r.tab === tabCursor)
			: rows.findIndex((r) => "alias" in r && r.alias === ws.selected);
		const next =
			i < 0 ? (delta > 0 ? 0 : rows.length - 1) : Math.min(Math.max(i + delta, 0), rows.length - 1);
		goTo(rows[next]);
	}

	/** Puts the keyboard into the tab under the cursor. */
	function enterTab(id: string) {
		ws.activate(id);
		focusContent();
	}

	function openMenu(host: Host, x: number, y: number, tab?: string) {
		menu = { host, x, y, tab };
		menuOpen = true;
	}

	function openMenuAt(host: Host, anchor: Element) {
		const r = anchor.getBoundingClientRect();
		openMenu(host, r.left, r.bottom);
	}

	const vim = { g: false };
	let listFocused = $state(false);

	// At start the keyboard belongs to the host list, with the first host chosen, so j/k and
	// Enter work before anything has been clicked.
	let autofocused = false;
	$effect(() => {
		if (autofocused || !ws.hostsLoaded || !listEl) return;
		autofocused = true;
		if (!ws.tabs.length && (!document.activeElement || document.activeElement === document.body)) {
			if (!ws.selected && visible.length) ws.select(visible[0].alias);
			listEl.focus();
		}
	});

	function onkeydown(e: KeyboardEvent) {
		const inFilter = e.target === inputEl;
		if (e.target instanceof HTMLInputElement && !inFilter) return;

		if (e.key === "/" && !inFilter) {
			e.preventDefault();
			inputEl?.focus();
			inputEl?.select();
			return;
		}
		if (inFilter && e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			if (query) query = "";
			else inputEl?.blur();
			return;
		}
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			move(e.key === "ArrowDown" ? 1 : -1);
			return;
		}
		if (!inFilter && tabCursor && (e.key === "Enter" || e.key === "Delete")) {
			e.preventDefault();
			if (e.key === "Enter") enterTab(tabCursor);
			else ws.closeTab(tabCursor);
			return;
		}
		if (!inFilter && e.key === "Escape" && ws.tabs.length) {
			e.preventDefault();
			focusContent();
			return;
		}
		if (!inFilter && settings.vimKeys) {
			const m = vimMotion(e, vim);
			if (m) {
				e.preventDefault();
				const page = Math.max(1, Math.floor((scrollEl?.clientHeight ?? 400) / ROW_PX / 2));
				if (m === "down") move(1);
				else if (m === "up") move(-1);
				else if (m === "halfDown") for (let n = 0; n < page; n++) move(1);
				else if (m === "halfUp") for (let n = 0; n < page; n++) move(-1);
				else if ((m === "first" || m === "last") && rows.length) {
					goTo(rows[m === "first" ? 0 : rows.length - 1]);
				} else if (m === "in" && tabCursor) {
					enterTab(tabCursor);
				} else if (m === "in" && ws.selected) {
					// l: go to this host's open tab if there is one, otherwise open a shell.
					const open = ws.tabs.find((t) => t.alias === ws.selected);
					if (open) {
						ws.activate(open.id);
						focusContent();
					} else void ws.openShell(ws.selected);
				}
				return;
			}
			if (e.key === "g") return;
		}
		if (e.key === "Enter") {
			const alias = ws.selected;
			if (!alias) return;
			e.preventDefault();
			if (e.ctrlKey || e.metaKey) void ws.openFiles(alias);
			else void ws.openShell(alias);
			return;
		}
		if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
			const host = ws.hosts.find((h) => h.alias === ws.selected);
			const el = listEl?.querySelector<HTMLElement>(`[data-alias="${CSS.escape(ws.selected ?? "")}"]`);
			if (!host || !el) return;
			e.preventDefault();
			const r = el.getBoundingClientRect();
			openMenu(host, r.left + 16, r.bottom);
		}
	}
</script>

<!-- Keys for the whole sidebar (filter and list) are handled here. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="flex h-full min-h-0 flex-col text-sm" {onkeydown}>
	<!-- Header -->
	<div class="flex h-9 shrink-0 items-center gap-2 px-3">
		<span class="section-label">Hosts</span>
		<span class="measured text-[10px] text-muted-foreground/60">{ws.hosts.length}</span>
		<div class="ml-auto flex items-center gap-0.5">
			<IconButton label="Import ~/.ssh/config" size="icon-xs" class="text-muted-foreground hover:bg-hover hover:text-foreground" onclick={() => void ws.importConfig()}>
				<DownloadIcon />
			</IconButton>
			<IconButton label="New host" size="icon-xs" class="text-muted-foreground hover:bg-hover hover:text-foreground" onclick={() => ws.editHost(null)}>
				<PlusIcon />
			</IconButton>
		</div>
	</div>

	<!-- Filter: filters the host list only; the open tabs always stay visible. -->
	<div class="shrink-0 px-2 pb-2">
		<div class="relative">
			<SearchIcon
				class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
			/>
			<Input
				bind:ref={inputEl}
				bind:value={query}
				data-host-search
				placeholder="Filter…"
				autocomplete="off"
				spellcheck={false}
				aria-label="Filter hosts"
				class="pr-7 pl-8 placeholder:text-muted-foreground/70"
			/>
			{#if query}
				<Button
					variant="ghost"
					size="icon-xs"
					tabindex={-1}
					aria-label="Clear filter"
					class="absolute top-1/2 right-1.5 size-5 -translate-y-1/2"
					onclick={() => {
						query = "";
						inputEl?.focus();
					}}
				>
					<XIcon class="size-3" />
				</Button>
			{/if}
		</div>
	</div>

	<!-- One scroll area: open tabs on top, the host list below. -->
	<div bind:this={scrollEl} class="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
		{#if settings.sidebarStyle === "activity"}<OpenTabs
				cursor={tabCursor}
				{listFocused}
				onmenu={(alias, x, y, tab) => {
					const host = ws.hosts.find((h) => h.alias === alias);
					if (host) openMenu(host, x, y, tab);
				}}
			/>{/if}

		<!-- List. Inline outline: none, because the selected row shows focus and the global
		     :focus-visible ring is unlayered, so no utility class can remove it. -->
		<div
			bind:this={listEl}
			role="listbox"
			aria-label="Hosts"
			data-host-list
			tabindex="0"
			style="outline: none"
			onfocusin={() => {
				listFocused = true;
				if (!ws.selected && visible.length) ws.select(visible[0].alias);
			}}
			onfocusout={(e) => {
				if (!listEl?.contains(e.relatedTarget as Node)) listFocused = false;
			}}
		>
			{#if !ws.hostsLoaded}
				<div class="flex flex-col gap-0.5" aria-busy="true">
					{#each [60, 45, 72, 52, 38] as w, i (i)}
						<div class="flex h-8 items-center gap-2 px-2">
							<Skeleton class="size-2 shrink-0 rounded-full" />
							<Skeleton class="h-3" style="width: {w}%" />
						</div>
					{/each}
				</div>
			{:else if ws.hosts.length === 0}
				<div class="flex flex-col items-center gap-1.5 px-4 py-10 text-center">
					<p class="text-[13px] font-medium text-foreground">No hosts yet</p>
					<p class="text-xs text-muted-foreground">hop reads ~/.ssh/hop.config</p>
					<div class="mt-3 flex flex-wrap justify-center gap-2">
						<Button size="sm" variant="secondary" onclick={() => void ws.importConfig()}>
							<DownloadIcon />
							Import ~/.ssh/config
						</Button>
						<Button size="sm" onclick={() => ws.editHost(null)}>
							<PlusIcon />
							New host
						</Button>
					</div>
				</div>
			{:else if sections.length === 0}
				<div class="flex flex-col items-center gap-2 px-4 py-10 text-center">
					<p class="text-[13px] text-foreground">No hosts match "{query.trim()}"</p>
					<Button size="sm" variant="ghost" onclick={() => (query = "")}>Clear filter</Button>
				</div>
			{:else}
				{#each sections as s (s.key)}
					<Disclosure
						class="mb-2"
						tabindex={-1}
						triggerClass="h-6 gap-1 rounded-md px-2 tracking-[0.08em] text-muted-foreground/80"
						bind:open={() => !isCollapsed(s.key), () => toggle(s.key)}
					>
						{#snippet label()}
							{#if s.pinned}<PinIcon class="size-3 shrink-0" />{/if}
							<span class="min-w-0 truncate">{s.title}</span>
							<span class="measured ml-auto text-[10px] font-normal tabular-nums normal-case text-muted-foreground/60">{s.items.length}</span>
						{/snippet}
						<div class="flex flex-col gap-0.5">
							{#each s.items as { host: h, hit } (h.alias)}
								{@const selected = ws.selected === h.alias}
								{@const tunnels = ws.runningTunnels(h.alias)}
								{@const connected = asStatus(ws.statuses[h.alias]) === "connected"}
								{@const idle = asStatus(ws.statuses[h.alias]) === "idle"}
								{@const side = slotText(h, settings.hostRowSide)}
								{@const second = slotText(h, settings.hostRowSecond)}
								<!-- Options take no focus; the listbox handles the keys (arrows, j/k, Enter). -->
								<!-- svelte-ignore a11y_click_events_have_key_events -->
								<div
									animate:flip={{ duration: 200 }}
									role="option"
									aria-selected={selected}
									tabindex="-1"
									data-alias={h.alias}
									title={h.description ? `${targetOf(h)}\n${h.description}` : targetOf(h)}
									class={cn(
										// py-1 around an h-6 first line keeps a one-line row at 32px (ROW_PX); a second line
										// only adds its own height.
										"group relative flex cursor-default items-start gap-2.5 rounded-md px-2.5 py-1 transition-colors duration-(--dur-micro) hover:bg-hover",
										// Raised like the active tab in the tab bar: neutral, so it suits every theme, and
										// lifted by a shadow so it reads over the art. The ring shows the list has the keyboard.
										selected && "bg-foreground/[0.1] text-foreground shadow-(--shadow-raise) hover:bg-foreground/[0.12]",
										selected && listFocused && !tabCursor && "ring-1 ring-signal/40 ring-inset",
									)}
									onclick={() => {
										tabCursorId = null;
										ws.select(h.alias);
										listEl?.focus();
									}}
									ondblclick={() => void ws.openShell(h.alias)}
									oncontextmenu={(e) => {
										e.preventDefault();
										ws.select(h.alias);
										openMenu(h, e.clientX, e.clientY);
									}}
								>
									<!-- Idle dots stay dim, so only live connections draw the eye. -->
									<span class="flex h-6 shrink-0 items-center">
										<StatusDot status={ws.statuses[h.alias]} class={idle ? "opacity-50" : undefined} />
									</span>
									<!-- The second line runs under the whole first line, so it gets the row's full width. -->
									<div class="flex min-w-0 flex-1 flex-col">
										<div class="flex h-6 min-w-0 items-center gap-2.5">
											<!-- Connected hosts read brighter, so the list shows where you are logged in. -->
											<span
												class={cn(
													"min-w-0 flex-1 truncate text-[13px] [font-variant-numeric:tabular-nums]",
													connected || selected ? "font-medium text-foreground" : "text-ink-2 group-hover:text-foreground",
												)}
											>
												{#each runs(h.alias, hit) as r, ri (ri)}{#if r.hit}<span class="text-signal-text">{r.text}</span>{:else}{r.text}{/if}{/each}
											</span>
											{#if tunnels > 0}
												<span class="measured shrink-0 text-[10px] text-cool" title="{tunnels} running tunnel{tunnels === 1 ? '' : 's'}">⇄{tunnels}</span>
											{/if}
											{#if side}
												<span class="measured ml-auto max-w-[45%] shrink truncate text-right text-[11.5px] text-muted-foreground/70 group-hover:hidden">{side}</span>
											{/if}
											<Button
												variant="ghost"
												size="icon-xs"
												tabindex={-1}
												aria-label="Actions for {h.alias}"
												class="hidden group-hover:inline-flex focus-visible:inline-flex [&_svg]:size-3.5"
												onclick={(e) => {
													e.stopPropagation();
													ws.select(h.alias);
													openMenuAt(h, e.currentTarget);
												}}
												ondblclick={(e) => e.stopPropagation()}
											>
												<EllipsisIcon />
											</Button>
										</div>
										{#if second}
											<span class="-mt-0.5 truncate pb-0.5 text-[11.5px] leading-tight text-muted-foreground/70">{second}</span>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					</Disclosure>
				{/each}
			{/if}
		</div>
	</div>
</div>

<!-- One menu for every row: positioned at the pointer through an invisible trigger. -->
<DropdownMenu.Root bind:open={menuOpen}>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<span
				{...props}
				aria-hidden="true"
				tabindex="-1"
				class="pointer-events-none fixed size-px"
				style:left="{menu?.x ?? 0}px"
				style:top="{menu?.y ?? 0}px"
			></span>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content class="w-52" align="start">
		{#if menu}
			{@const h = menu.host}
			{@const tab = menu.tab}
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
			<DropdownMenu.Item onSelect={() => (ws.tunnelsFor = h.alias)}>
				<ArrowLeftRightIcon />
				Tunnels…
			</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={() => ws.editHost(h)}>
				<PencilIcon />
				Edit…
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => void ws.pin(h.alias, !h.pinned)}>
				{#if h.pinned}<PinOffIcon />Unpin{:else}<PinIcon />Pin{/if}
			</DropdownMenu.Item>
			{#if asStatus(ws.statuses[h.alias]) === "connected"}
				<DropdownMenu.Item onSelect={() => void ws.disconnect(h.alias)}>
					<UnplugIcon />
					Disconnect
				</DropdownMenu.Item>
			{/if}
			{#if asStatus(ws.statuses[h.alias]) === "lost"}
				<DropdownMenu.Item onSelect={() => void ws.reconnect(h.alias)}>
					<RotateCwIcon />
					Reconnect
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
