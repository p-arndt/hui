<script lang="ts">
	import type { Host } from "$bindings/hui/services/models";
	import { flip } from "svelte/animate";
	import { slide } from "svelte/transition";
	import { tick } from "svelte";
	import { cn } from "$lib/utils";
	import { ws } from "$lib/state/workspace.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Skeleton } from "$lib/components/ui/skeleton";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import Disclosure from "$lib/components/common/Disclosure.svelte";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import { STATUS_BADGE, STATUS_TEXT, asStatus } from "$lib/status";
	import { matchHost, runs, targetOf, type Match } from "./match";
	import DownloadIcon from "@lucide/svelte/icons/download";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import SearchIcon from "@lucide/svelte/icons/search";
	import XIcon from "@lucide/svelte/icons/x";
	import PinIcon from "@lucide/svelte/icons/pin";
	import PinOffIcon from "@lucide/svelte/icons/pin-off";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import ServerIcon from "@lucide/svelte/icons/server";
	import { focusContent, vimMotion } from "$lib/keys.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import FolderTreeIcon from "@lucide/svelte/icons/folder-tree";
	import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import UnplugIcon from "@lucide/svelte/icons/unplug";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import TrashIcon from "@lucide/svelte/icons/trash";

	const COLLAPSE_KEY = "hui.sidebar.collapsed";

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
	let listEl = $state<HTMLDivElement | null>(null);
	let menu = $state<{ host: Host; x: number; y: number } | null>(null);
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

	const selectedHost = $derived(ws.hosts.find((h) => h.alias === ws.selected) ?? null);

	const statusOf = (alias: string) => asStatus(ws.statuses[alias]);

	/** Second line: user@host, without repeating the host when the alias already says it. */
	function subtitleOf(h: Host): string {
		const user = h.user ? `${h.user}@` : "";
		const host = h.hostName && h.hostName !== h.alias ? h.hostName : "";
		const port = h.port && h.port !== 22 ? `:${h.port}` : "";
		if (!host) return user ? `${user.slice(0, -1)}${port}` : port.slice(1) || "ssh";
		return `${user}${host}${port}`;
	}

	function scrollToAlias(alias: string) {
		tick().then(() => {
			const el = listEl?.querySelector<HTMLElement>(`[data-alias="${CSS.escape(alias)}"]`);
			el?.scrollIntoView({ block: "nearest" });
		});
	}

	function move(delta: 1 | -1) {
		const rows = visible;
		if (!rows.length) return;
		const i = rows.findIndex((h) => h.alias === ws.selected);
		const next =
			i < 0 ? (delta > 0 ? 0 : rows.length - 1) : Math.min(Math.max(i + delta, 0), rows.length - 1);
		ws.select(rows[next].alias);
		scrollToAlias(rows[next].alias);
	}

	function openMenu(host: Host, x: number, y: number) {
		menu = { host, x, y };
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
		if (!inFilter && e.key === "Escape" && ws.tabs.length) {
			e.preventDefault();
			focusContent();
			return;
		}
		if (!inFilter && settings.vimKeys) {
			const m = vimMotion(e, vim);
			if (m) {
				e.preventDefault();
				const rows = visible;
				const page = Math.max(1, Math.floor((listEl?.clientHeight ?? 400) / 44 / 2));
				if (m === "down") move(1);
				else if (m === "up") move(-1);
				else if (m === "halfDown") for (let n = 0; n < page; n++) move(1);
				else if (m === "halfUp") for (let n = 0; n < page; n++) move(-1);
				else if ((m === "first" || m === "last") && rows.length) {
					const h = rows[m === "first" ? 0 : rows.length - 1];
					ws.select(h.alias);
					scrollToAlias(h.alias);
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
			<span class="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Hosts</span>
			<Badge class="measured h-4 text-[10px]">{ws.hosts.length}</Badge>
			<div class="ml-auto flex items-center gap-0.5">
				<IconButton label="Import ~/.ssh/config" size="icon-xs" onclick={() => void ws.importConfig()}>
					<DownloadIcon />
				</IconButton>
				<IconButton label="New host" size="icon-xs" onclick={() => ws.editHost(null)}>
					<PlusIcon />
				</IconButton>
			</div>
		</div>

		<!-- Filter -->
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
					class="bg-raised/60 pr-7 pl-8 text-[13px]"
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

		<!-- List. Inline outline: none, because the selected row shows focus and the global
		     :focus-visible ring is unlayered, so no utility class can remove it. -->
		<div
			bind:this={listEl}
			role="listbox"
			aria-label="Hosts"
			data-host-list
			tabindex="0"
			style="outline: none"
			class="min-h-0 flex-1 overflow-y-auto px-2 pb-2"
			onfocusin={() => {
				listFocused = true;
				if (!ws.selected && visible.length) ws.select(visible[0].alias);
			}}
			onfocusout={(e) => {
				if (!listEl?.contains(e.relatedTarget as Node)) listFocused = false;
			}}
		>
			{#if !ws.hostsLoaded}
				<div class="flex flex-col gap-px" aria-busy="true">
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
						class="mb-1"
						tabindex={-1}
						triggerClass="h-7 gap-1 rounded-md px-1.5"
						bind:open={() => !isCollapsed(s.key), () => toggle(s.key)}
					>
						{#snippet label()}
							{#if s.pinned}<PinIcon class="size-3 shrink-0" />{/if}
							<span class="min-w-0 truncate">{s.title}</span>
							<span class="measured ml-auto text-[10px] font-normal normal-case">{s.items.length}</span>
						{/snippet}
						<div class="flex flex-col gap-px">
								{#each s.items as { host: h, hit } (h.alias)}
									{@const status = statusOf(h.alias)}
									{@const selected = ws.selected === h.alias}
									{@const tunnels = ws.runningTunnels(h.alias)}
									<!-- Options take no focus; the listbox handles the keys (arrows, j/k, Enter). -->
									<!-- svelte-ignore a11y_click_events_have_key_events -->
									<div
										animate:flip={{ duration: 200 }}
										role="option"
										aria-selected={selected}
										tabindex="-1"
										data-alias={h.alias}
										title={targetOf(h)}
										class={cn(
											"group relative flex h-11 cursor-default items-center gap-2.5 rounded-lg pr-1.5 pl-2 text-ink-2 transition-colors duration-(--dur-micro) hover:bg-hover/80 hover:text-foreground",
											selected && "bg-signal-soft text-foreground hover:bg-signal-soft",
											selected && listFocused && "ring-1 ring-signal ring-inset",
										)}
										onclick={() => {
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
										<!-- Tile with the status dot on its corner, like an avatar. -->
										<span
											class={cn(
												"relative grid size-7 shrink-0 place-items-center rounded-md border transition-colors duration-(--dur-micro)",
												status === "connected"
													? "border-ok/30 bg-ok-soft text-ok"
													: selected
														? "border-signal/30 bg-background/60 text-signal-text"
														: "border-rule-2/70 bg-raised/70 text-muted-foreground",
											)}
										>
											<ServerIcon class="size-3.5" strokeWidth={1.75} />
											<span
												class={cn(
													"absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-current ring-2 ring-chrome",
													STATUS_TEXT[status],
												)}
												title={status}
											></span>
										</span>
										<span class="flex min-w-0 flex-1 flex-col leading-tight">
											<span class="truncate text-[13px] font-medium text-foreground [font-variant-numeric:tabular-nums]">
												{#each runs(h.alias, hit) as r, ri (ri)}{#if r.hit}<span class="text-signal-text">{r.text}</span>{:else}{r.text}{/if}{/each}
											</span>
											<span class="measured mt-0.5 truncate text-[11px] text-muted-foreground">{subtitleOf(h)}</span>
										</span>
										{#if tunnels > 0}
											<Badge variant="cool" class="measured h-4 px-1 text-[10px]" title="{tunnels} running tunnel{tunnels === 1 ? '' : 's'}">⇄{tunnels}</Badge>
										{/if}
										{#if h.pinned}
											<PinIcon class="size-3 shrink-0 text-muted-foreground group-hover:hidden" />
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
								{/each}
						</div>
					</Disclosure>
				{/each}
			{/if}
		</div>

		<!-- Details -->
		{#if selectedHost}
			{@const s = selectedHost}
			{@const st = statusOf(s.alias)}
			<div
				transition:slide={{ duration: 200 }}
				class="m-2 shrink-0 grid gap-3 rounded-lg border border-rule-2/60 bg-raised/50 p-3 text-xs"
			>
				<div class="flex items-center justify-between gap-2">
					<span class="min-w-0 truncate text-sm font-medium text-foreground">{s.alias}</span>
					<Badge variant={STATUS_BADGE[st]}>{st}</Badge>
				</div>
				<dl class="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5">
					<dt class="text-muted-foreground">Address</dt>
					<dd class="measured truncate text-foreground">{targetOf(s)}</dd>
					<dt class="text-muted-foreground">Key</dt>
					<dd class={cn("measured truncate", !s.identityFile && "text-muted-foreground italic")}>
						{s.identityFile || "agent"}
					</dd>
					{#if s.proxyJump}
						<dt class="text-muted-foreground">Jump</dt>
						<dd class="measured truncate">{s.proxyJump}</dd>
					{/if}
					{#if s.proxyCommand}
						<dt class="text-muted-foreground">Proxy</dt>
						<dd class="measured truncate">{s.proxyCommand}</dd>
					{/if}
					{#if s.defaultDir}
						<dt class="text-muted-foreground">Directory</dt>
						<dd class="measured truncate">{s.defaultDir}</dd>
					{/if}
				</dl>
				{#if s.tags?.length}
					<div class="flex flex-wrap gap-1">
						{#each s.tags as t (t)}
							<Badge class="measured">{t}</Badge>
						{/each}
					</div>
				{/if}
				<div class="grid grid-cols-[1fr_1fr_auto] gap-1.5">
					<Button size="sm" onclick={() => void ws.openShell(s.alias)}>
						<SquareTerminalIcon />
						Shell
					</Button>
					<Button size="sm" variant="secondary" onclick={() => void ws.openFiles(s.alias)}>
						<FolderTreeIcon />
						Files
					</Button>
					<IconButton label="Tunnels" side="top" onclick={() => (ws.tunnelsFor = s.alias)}>
						<ArrowLeftRightIcon />
					</IconButton>
				</div>
			</div>
		{/if}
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
				{@const st = statusOf(h.alias)}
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
				{#if st === "connected"}
					<DropdownMenu.Item onSelect={() => void ws.disconnect(h.alias)}>
						<UnplugIcon />
						Disconnect
					</DropdownMenu.Item>
				{/if}
				{#if st === "lost"}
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
