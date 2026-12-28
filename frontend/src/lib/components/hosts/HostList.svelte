<script lang="ts">
	// The host sidebar: filter, pinned and grouped hosts in one-line rows. In the "activity"
	// style the open tabs sit on top of the list (OpenTabs).
	import type { Host } from "$bindings/hui/services/models";
	import { flip } from "svelte/animate";
	import { prefersReducedMotion } from "svelte/motion";
	import { tick } from "svelte";
	import { cn } from "$lib/utils";
	import { ws } from "$lib/state/workspace.svelte";
	import { asStatus } from "$lib/status";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Skeleton } from "$lib/components/ui/skeleton";
	import Disclosure from "$lib/components/common/Disclosure.svelte";
	import IconButton from "$lib/components/common/IconButton.svelte";
	import { targetOf } from "./match";
	import {
		buildSections,
		orderUpdate,
		previewSections,
		screenOrder,
		withHidden,
		type OrderChange,
		type Section,
	} from "./sections";
	import DownloadIcon from "@lucide/svelte/icons/download";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import SearchIcon from "@lucide/svelte/icons/search";
	import XIcon from "@lucide/svelte/icons/x";
	import PinIcon from "@lucide/svelte/icons/pin";
	import FolderPlusIcon from "@lucide/svelte/icons/folder-plus";
	import FolderJumpDialog from "./FolderJumpDialog.svelte";
	import { folderJump } from "./jump";
	import { tabColorLabel, tabColorValue } from "$lib/tab-colors";
	import { focusContent, vimMotion } from "$lib/keys.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import OpenTabs, { groupOpenTabs } from "./OpenTabs.svelte";
	import HostRowBody from "./HostRowBody.svelte";
	import HostMenu, { type HostMenuAt } from "./HostMenu.svelte";
	import FolderMenu, { type FolderMenuAt } from "./FolderMenu.svelte";
	import DragOverlay from "./DragOverlay.svelte";
	import { SidebarDrag } from "./sidebar-drag.svelte";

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

	let {
		rail = false,
		busy = $bindable(false),
	}: {
		/** The sidebar is a rail of icons that opens over the window; what has no room in it is styled
		 *  with the `rail:` variant (app.css), so every row keeps its place while it opens. */
		rail?: boolean;
		/** Something is going on in here that a closing rail would interrupt. */
		busy?: boolean;
	} = $props();

	let query = $state("");
	let filterFocused = $state(false);
	let collapsed = $state<string[]>(loadCollapsed());
	let inputEl = $state<HTMLInputElement | null>(null);
	let scrollEl = $state<HTMLDivElement | null>(null);
	let listEl = $state<HTMLDivElement | null>(null);
	let menu = $state<HostMenuAt | null>(null);
	let menuOpen = $state(false);

	const q = $derived(query.trim().toLowerCase());
	const filtering = $derived(q.length > 0);

	const mode = $derived(settings.hostSort);

	// ---------- drag and drop (sidebar-drag.svelte.ts) ----------

	const reduce = $derived(prefersReducedMotion.current);
	const drag: SidebarDrag = new SidebarDrag({
		list: () => listEl,
		scroller: () => scrollEl,
		canDrag: () => !filtering,
		reduceMotion: () => reduce,
		sections: () => sections,
		baseSections: () => baseSections,
		folderNames: () => folderNames,
		baseFolderNames: () => baseFolderNames,
		isCollapsed: (key) => isCollapsed(key),
		dropFolder: (name, index) => placeFolder(name, index),
		dropHosts: (s) => saveSection(s, s.items.map((i) => i.host.alias)),
	});
	$effect(() => () => drag.dispose());

	/** Hosts with open tabs: in the activity style they sit in the Open block on top and leave
	 *  their section meanwhile, so no host shows twice. A filter still finds them in place. */
	const hidden = $derived(
		settings.sidebarStyle === "activity" && !filtering ? new Set(ws.tabs.map((t) => t.alias)) : new Set<string>(),
	);

	const baseSections: Section[] = $derived(
		buildSections({ hosts: ws.hosts, folders: ws.folders, query: q, mode, hidden, dragHost: drag.host }),
	);

	/** The sections as shown: while dragging, with the dragged host or folder already at its
	 *  target, marked as the ghost (the gap the overlay lands in). */
	const sections = $derived.by<Section[]>(() => {
		const d = drag.current;
		if (!d?.started || !d.target) return baseSections;
		return previewSections(baseSections, d.kind, d.id, d.target);
	});

	/** Folder names in the order shown. */
	const folderNames = $derived(sections.flatMap((s) => (s.folder ? [s.folder] : [])));
	const baseFolderNames = $derived(baseSections.flatMap((s) => (s.folder ? [s.folder] : [])));

	/** Saves an order change; outside manual sort it first keeps the screen order, then
	 *  switches to manual. */
	async function saveOrder(change: OrderChange) {
		const screen = mode === "manual" ? null : screenOrder(sections, ws.hosts, hidden, mode);
		const ok = await ws.applyOrder(orderUpdate(change, screen));
		if (ok && mode !== "manual") settings.set({ hostSort: "manual" });
	}

	const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

	/** Saves section s as holding list, in that order; nothing when that is how it already is. */
	async function saveSection(s: Section, list: string[]) {
		const before = baseSections.find((x) => x.key === s.key)?.items.map((i) => i.host.alias) ?? [];
		if (same(before, list)) return;
		list = withHidden(s, list, ws.hosts, hidden, mode);
		if (s.pinned) await saveOrder({ pinned: list });
		else if (s.folder !== null) await saveOrder({ group: [s.folder, list] });
	}

	/** Puts alias at index among the other hosts of s (keyboard moves). */
	function placeHost(alias: string, s: Section, index: number) {
		const list = s.items.map((i) => i.host.alias).filter((a) => a !== alias);
		list.splice(index, 0, alias);
		return saveSection(s, list);
	}

	/** Puts folder name at index among the other folders. */
	async function placeFolder(name: string, index: number) {
		const list = baseFolderNames.filter((n) => n !== name);
		list.splice(index, 0, name);
		if (!same(list, baseFolderNames)) await saveOrder({ folders: list });
	}

	/** Heading attributes: folders drag and have a menu. */
	function headerAttrs(s: Section): Record<string, unknown> {
		return {
			"data-folder": s.folder || undefined,
			onpointerdown: (e: PointerEvent) => {
				if (s.folder) drag.press(e, "folder", s.folder, false);
			},
			oncontextmenu: (e: MouseEvent) => {
				if (!s.folder) return;
				e.preventDefault();
				folderMenu = { name: s.folder, x: e.clientX, y: e.clientY };
				folderMenuOpen = true;
			},
		};
	}

	// ---------- folder names: create and rename inline ----------

	/** The inline "new folder" row; forAlias moves that host into the new folder. */
	let creating = $state<{ forAlias: string | null } | null>(null);
	let renaming = $state<string | null>(null);
	let folderMenu = $state<FolderMenuAt | null>(null);
	let folderMenuOpen = $state(false);
	/** The folder whose jump host dialog is open. */
	let jumpFolder = $state<string | null>(null);

	$effect(() => {
		busy = filterFocused || query !== "" || creating !== null || renaming !== null || menuOpen || folderMenuOpen || drag.current !== null;
	});

	async function submitNewFolder(name: string) {
		const c = creating;
		creating = null;
		name = name.trim();
		if (!c || !name) return;
		if (c.forAlias) await ws.applyOrder({ groups: { [name]: [c.forAlias] } });
		else await ws.addFolder(name);
	}

	async function submitRename(oldName: string, name: string) {
		// Enter or Escape already ended this rename; the blur that follows must not run it again.
		if (renaming !== oldName) return;
		renaming = null;
		name = name.trim();
		if (!name || name === oldName) return;
		if (await ws.renameFolder(oldName, name)) {
			const k = `g:${oldName}`;
			if (collapsed.includes(k)) {
				collapsed = collapsed.filter((x) => x !== k);
				toggle(`g:${name}`);
			}
		}
	}

	/** Enter saves, Escape cancels, leaving the field saves. */
	function nameKeys(e: KeyboardEvent, submit: (v: string) => void, cancel: () => void) {
		e.stopPropagation();
		if (e.key === "Enter") {
			e.preventDefault();
			submit((e.currentTarget as HTMLInputElement).value);
		} else if (e.key === "Escape") {
			e.preventDefault();
			cancel();
		}
	}

	function focusSelect(el: HTMLInputElement) {
		el.focus();
		el.select();
	}

	/** Alt+↑/↓ moves the selected host within its section, or the focused folder (FOLD-40/41). */
	function moveByKey(e: KeyboardEvent, d: 1 | -1): boolean {
		if (filtering) return false;
		const folderEl = (e.target as HTMLElement | null)?.closest?.<HTMLElement>("[data-folder]");
		if (folderEl?.dataset.folder) {
			const name = folderEl.dataset.folder;
			const i = folderNames.indexOf(name);
			const j = i + d;
			if (i >= 0 && j >= 0 && j < folderNames.length) {
				// The heading is redrawn; give it the focus back so the next Alt+arrow works.
				void placeFolder(name, j).then(() =>
					tick().then(() => listEl?.querySelector<HTMLElement>(`[data-folder="${CSS.escape(name)}"]`)?.focus()),
				);
			}
			return true;
		}
		const alias = ws.selected;
		if (!alias || tabCursor) return false;
		const s = sections.find((x) => x.items.some((it) => it.host.alias === alias));
		if (!s) return false;
		const i = s.items.findIndex((it) => it.host.alias === alias);
		const j = i + d;
		if (j >= 0 && j < s.items.length) {
			void placeHost(alias, s, j);
			scrollToAlias(alias);
		}
		return true;
	}

	/** Filtering shows matches even inside collapsed sections. */
	function isCollapsed(key: string): boolean {
		return drag.folder !== null || (!filtering && collapsed.includes(key));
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
		if (!inFilter && e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
			if (moveByKey(e, e.key === "ArrowDown" ? 1 : -1)) e.preventDefault();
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
		if (!inFilter && settings.vimMode) {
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
					// l: go to this host's open tab if there is one, otherwise open the host.
					const open = ws.tabs.find((t) => t.alias === ws.selected);
					if (open) {
						ws.activate(open.id);
						focusContent();
					} else void ws.open(ws.selected);
				}
				return;
			}
			if (e.key === "g") return;
		}
		if (e.key === "Enter") {
			const alias = ws.selected;
			if (!alias) return;
			e.preventDefault();
			void ws.open(alias, e.ctrlKey || e.metaKey);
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
<div class="@container flex h-full min-h-0 flex-col text-sm" {onkeydown}>
	{#snippet buttons()}
		<IconButton label="Import ~/.ssh/config" size="icon-xs" class="text-muted-foreground hover:bg-hover hover:text-foreground" onclick={() => void ws.importConfig()}>
			<DownloadIcon />
		</IconButton>
		<IconButton label="New folder" size="icon-xs" class="text-muted-foreground hover:bg-hover hover:text-foreground" onclick={() => (creating = { forAlias: null })}>
			<FolderPlusIcon />
		</IconButton>
		<IconButton label="New host" size="icon-xs" class="text-muted-foreground hover:bg-hover hover:text-foreground" onclick={() => ws.editHost(null)}>
			<PlusIcon />
		</IconButton>
	{/snippet}

	<!-- The rail has no header: over its icons it would be a gap. The buttons sit beside the filter. -->
	{#if !rail}
		<div class="flex h-9 shrink-0 items-center gap-2 px-3">
			<!-- In a narrow sidebar the count goes first, then the word; the buttons stay. -->
			<span class="section-label hidden @min-[148px]:inline">Hosts</span>
			<span class="measured hidden text-[10px] text-muted-foreground/60 @min-[172px]:inline">{ws.hosts.length}</span>
			<div class="ml-auto flex items-center gap-0.5">{@render buttons()}</div>
		</div>
	{/if}

	<!-- Filter: filters the host list only; the open tabs always stay visible. -->
	<div class={["flex shrink-0 items-center gap-1 px-2 pb-2 rail:pr-0.5", rail && "pt-1"]}>
		<div class="relative min-w-0 flex-1 rounded-md rail:hover:bg-hover">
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
				onfocus={() => (filterFocused = true)}
				onblur={() => (filterFocused = false)}
				class="pr-7 pl-8 placeholder:text-muted-foreground/70 rail:cursor-pointer rail:border-transparent! rail:bg-transparent! rail:px-0 rail:shadow-none! rail:placeholder:text-transparent"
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
		{#if rail}<div class="flex shrink-0 items-center gap-0.5 rail:hidden">{@render buttons()}</div>{/if}
	</div>

	<!-- One scroll area: open tabs on top, the host list below. -->
	<div bind:this={scrollEl} class="min-h-0 flex-1 overflow-y-auto px-2 pb-2 rail:pr-0.5 rail:[scrollbar-width:none] rail:[&::-webkit-scrollbar]:hidden">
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
			class={cn("relative", drag.current?.started && "cursor-grabbing select-none")}
		>
			{#if creating}
				<div class="mb-2 flex h-6 items-center gap-1.5 px-2">
					<FolderPlusIcon class="size-3.5 shrink-0 text-muted-foreground" />
					<input
						use:focusSelect
						class="h-6 min-w-0 flex-1 rounded-sm bg-foreground/6 px-1.5 text-[12px] text-foreground outline-none ring-1 ring-signal/40"
						placeholder={creating.forAlias ? `Folder for ${creating.forAlias}` : "Folder name"}
						aria-label="New folder name"
						spellcheck={false}
						onkeydown={(e) => nameKeys(e, (v) => void submitNewFolder(v), () => (creating = null))}
						onblur={(e) => void submitNewFolder(e.currentTarget.value)}
					/>
				</div>
			{/if}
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
				<div class="flex flex-col items-center gap-1.5 px-4 py-10 text-center @max-[200px]:px-1 rail:hidden">
					<p class="text-[13px] font-medium text-foreground">No hosts yet</p>
					<p class="text-xs wrap-anywhere text-muted-foreground">hop reads ~/.ssh/hop.config</p>
					<!-- Too wide for a narrow sidebar; the buttons above and the start screen offer both as well. -->
					<div class="mt-3 flex flex-wrap justify-center gap-2 @max-[200px]:hidden">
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
					<div
						class={cn("relative", s.ghost && "rounded-md bg-foreground/5 outline-1 -outline-offset-1 outline-foreground/15 outline-dashed *:opacity-0")}
						data-sec={s.key}
						data-ghost={s.ghost || undefined}
						animate:flip={{ duration: reduce ? 0 : 200 }}
					>
					{#snippet renameHeader()}
						<div class="flex h-6 items-center gap-1.5 px-2">
							<input
								use:focusSelect
								value={s.folder}
								class="h-6 min-w-0 flex-1 rounded-sm bg-foreground/6 px-1.5 text-[12px] text-foreground outline-none ring-1 ring-signal/40"
								aria-label="Folder name"
								spellcheck={false}
								onkeydown={(e) => nameKeys(e, (v) => void submitRename(s.folder ?? "", v), () => (renaming = null))}
								onblur={(e) => void submitRename(s.folder ?? "", e.currentTarget.value)}
							/>
						</div>
					{/snippet}
					<Disclosure
						class="mb-2"
						tabindex={s.folder ? 0 : -1}
						triggerClass={cn(
							"relative h-6 gap-1 rounded-md px-2",
							// In the rail a line stands for the heading, and the chevron for one that is folded.
							isCollapsed(s.key)
								? "rail:[&>:not(svg:first-child)]:invisible"
								: "rail:*:invisible rail:before:absolute rail:before:left-2.5 rail:before:h-px rail:before:w-3.5 rail:before:bg-foreground/15",
							// A collapsed folder that would take the dragged host lights up.
							drag.host && drag.current?.target?.key === s.key && isCollapsed(s.key) && "bg-signal/10 text-foreground",
						)}
						triggerAttrs={headerAttrs(s)}
						header={renaming !== null && renaming === s.folder ? renameHeader : undefined}
						bind:open={() => !isCollapsed(s.key), () => toggle(s.key)}
					>
						{#snippet label()}
							{#if s.pinned}<PinIcon class="size-3 shrink-0" />{/if}
							<span class="min-w-0 truncate">{s.title}</span>
							{#if s.folder && settings.folderColor[s.folder]}
								<span
									class="size-2 shrink-0 rounded-full"
									style:background={tabColorValue(settings.folderColor[s.folder])}
									role="img"
									aria-label="Tab colour {tabColorLabel(settings.folderColor[s.folder])}"
									title="Tab colour of this folder: {tabColorLabel(settings.folderColor[s.folder])}"
								></span>
							{/if}
							{#if s.folder && folderJump(ws.folderJumps, s.folder)}
								{@const jump = folderJump(ws.folderJumps, s.folder)}
								<span
									class="measured min-w-0 truncate text-[10px] font-normal text-muted-foreground/60"
									title="Hosts in this folder connect through {jump} unless they set their own ProxyJump"
								>via {jump}</span>
							{/if}
							<span class="measured ml-auto text-[10px] font-normal tabular-nums text-muted-foreground/60">{s.items.length}</span>
						{/snippet}
						<div class="flex flex-col gap-0.5">
							<!-- Hidden while a host is dragged: it would come and go as the gap moves and
							     shift the list under the pointer. An empty folder's heading still takes the host. -->
							{#if !s.items.length && !drag.host}
								<div class="rounded-md px-2.5 py-1 text-[11.5px] text-muted-foreground/50 rail:invisible rail:whitespace-nowrap">
									{#if !s.folder}Drop here to take a host out of its folder{:else if ws.hosts.some((x) => x.pinned && (x.group ?? "").trim() === s.folder)}Only pinned hosts{:else}Empty – drag hosts here{/if}
								</div>
							{/if}
							{#each s.items as { host: h, hit, ghost } (h.alias)}
								{@const selected = ws.selected === h.alias}
								{@const connected = asStatus(ws.statuses[h.alias]) === "connected"}
								<!-- Options take no focus; the listbox handles the keys (arrows, j/k, Enter). -->
								<!-- svelte-ignore a11y_click_events_have_key_events -->
								<div
									animate:flip={{ duration: reduce ? 0 : 200 }}
									onpointerdown={(e) => drag.press(e, "host", h.alias, h.pinned)}
									data-ghost={ghost || undefined}
									role="option"
									aria-selected={selected}
									tabindex="-1"
									data-alias={h.alias}
									title={[h.alias, targetOf(h), h.description].filter(Boolean).join("\n")}
									class={cn(
										// py-1 around an h-6 first line keeps a one-line row at 32px (ROW_PX); a second line
										// only adds its own height.
										"group relative flex cursor-default items-start gap-2.5 rounded-md px-2.5 py-1 transition-colors duration-(--dur-micro) hover:bg-hover",
										// Raised like the active tab in the tab bar: neutral, so it suits every theme, and
										// lifted by a shadow so it reads over the art. The ring shows the list has the keyboard.
										selected && "bg-foreground/10 text-foreground shadow-(--shadow-raise) hover:bg-foreground/12",
										selected && listFocused && !tabCursor && "ring-1 ring-signal/40 ring-inset",
										// The gap the dragged row will land in.
										ghost && "bg-foreground/5 shadow-none outline-1 -outline-offset-1 outline-foreground/15 outline-dashed ring-0 *:opacity-0",
									)}
									onclick={() => {
										tabCursorId = null;
										ws.select(h.alias);
										// The list is taller than its scroll area: focusing it may scroll, and then a
										// double click's second click lands on another host.
										listEl?.focus({ preventScroll: true });
									}}
									ondblclick={() => void ws.open(h.alias)}
									oncontextmenu={(e) => {
										e.preventDefault();
										ws.select(h.alias);
										openMenu(h, e.clientX, e.clientY);
									}}
								>
									<HostRowBody
										host={h}
										{hit}
										{selected}
										{connected}
										onmenu={(anchor) => {
											ws.select(h.alias);
											openMenuAt(h, anchor);
										}}
									/>
								</div>
							{/each}
						</div>
					</Disclosure>
					</div>
				{/each}
			{/if}
		</div>
	</div>
</div>

{#if drag.current?.started && !drag.current.saving}
	{@const d = drag.current}
	<DragOverlay
		kind={d.kind}
		id={d.id}
		width={d.w}
		x={d.landing?.x ?? d.x - d.grabX}
		y={d.landing?.y ?? d.y - d.grabY}
		landing={!!d.landing}
	/>
{/if}

<HostMenu
	bind:open={menuOpen}
	at={menu}
	onnewfolder={(alias) => (creating = { forAlias: alias })}
	keepFocus={() => !!creating}
/>

<FolderMenu
	bind:open={folderMenuOpen}
	at={folderMenu}
	onrename={(name) => (renaming = name)}
	onjump={(name) => (jumpFolder = name)}
	keepFocus={() => !!renaming || jumpFolder !== null}
/>

<FolderJumpDialog bind:folder={jumpFolder} />