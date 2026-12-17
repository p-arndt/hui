<script lang="ts">
	// The host sidebar: filter, pinned and grouped hosts in one-line rows. In the "activity"
	// style the open tabs sit on top of the list (OpenTabs).
	import type { Host, TunnelInfo } from "$bindings/hui/services/models";
	import { flip } from "svelte/animate";
	import { prefersReducedMotion } from "svelte/motion";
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
	import FolderPlusIcon from "@lucide/svelte/icons/folder-plus";
	import FolderInputIcon from "@lucide/svelte/icons/folder-input";
	import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
	import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
	import CodeIcon from "@lucide/svelte/icons/code";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import UnplugIcon from "@lucide/svelte/icons/unplug";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import TrashIcon from "@lucide/svelte/icons/trash";
	import RouteIcon from "@lucide/svelte/icons/route";
	import FolderJumpDialog from "./FolderJumpDialog.svelte";
	import { folderJump } from "./jump";
	import ColorMenu from "$lib/components/common/ColorMenu.svelte";
	import { tabColorLabel, tabColorValue } from "$lib/tab-colors";
	import { focusContent, vimMotion } from "$lib/keys.svelte";
	import { settings, type HostRowField } from "$lib/state/settings.svelte";
	import OpenTabs, { groupOpenTabs } from "./OpenTabs.svelte";

	const COLLAPSE_KEY = "hui.sidebar.collapsed";

	/** Row height of a host row in px (h-8), for the half-page vim motions. */
	const ROW_PX = 32;

	/** Listening ports shown on a host row before the rest is folded into "+n". */
	const MARKER_PORTS = 2;

	/** The port a running tunnel listens on. */
	function tunnelPort(t: TunnelInfo): string {
		return t.listen.slice(t.listen.lastIndexOf(":") + 1) || String(t.forward.bindPort);
	}

	/** Hover text of a host's tunnel marker: every saved tunnel with its state, failed ones with the reason. */
	function tunnelTip(alias: string): string {
		return (ws.tunnels[alias] ?? [])
			.map((t) => {
				const label = ws.tunnelLabel(alias, t.forward);
				if (t.running) return `● ${label} · ${t.listen || `${t.forward.bindHost}:${t.forward.bindPort}`}`;
				return t.error ? `⚠ ${label}: ${t.error}` : `○ ${label} · stopped`;
			})
			.join("\n");
	}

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

	/** ghost: the dragged host's place in the drag preview. */
	type Item = { host: Host; hit: number[]; ghost?: boolean };
	/** folder: the folder name, "" for the hosts without one, null for Pinned. ghost: the
	 *  dragged folder's place in the drag preview. */
	type Section = { key: string; title: string; pinned: boolean; folder: string | null; items: Item[]; ghost?: boolean };

	const mode = $derived(settings.hostSort);

	/** Host order inside a section for the current sort setting. */
	function byMode(a: Host, b: Host, pinned: boolean): number {
		if (mode === "manual") return (pinned ? a.pinOrder - b.pinOrder : a.order - b.order) || a.alias.localeCompare(b.alias);
		if (mode === "recent") return b.visits - a.visits || b.lastConnect - a.lastConnect || a.alias.localeCompare(b.alias);
		return a.alias.localeCompare(b.alias);
	}

	// ---------- drag and drop ----------
	// Pointer based, so it can feel like a sortable list: the row lifts and follows the pointer
	// (an overlay), the list shows where it lands by moving the others aside (a live preview of
	// the new order, animated by flip), and on release the overlay settles into the gap.

	/** Dragging is off while filtering (FOLD-35): the list shows only part of each folder. */
	const canDrag = $derived(!filtering);
	const reduce = $derived(prefersReducedMotion.current);

	type Drag = {
		kind: "host" | "folder";
		/** The host alias or folder name. */
		id: string;
		pinned: boolean;
		/** The pressed element, measured when the drag starts. */
		el: HTMLElement;
		startX: number;
		startY: number;
		x: number;
		y: number;
		/** Where the pointer holds the item, from its top left corner. */
		grabX: number;
		grabY: number;
		w: number;
		h: number;
		/** False until the pointer has moved a few px; until then a press is a click. */
		started: boolean;
		/** Host: a section key and the index among that section's other hosts. Folder: key
		 *  "folders" and the index among the other folders. */
		target: { key: string; index: number } | null;
		/** The overlay settles here on release. */
		landing: { x: number; y: number } | null;
		/** The drop is being saved; the preview stays until the reload lands, so nothing jumps. */
		saving: boolean;
	};
	let drag = $state<Drag | null>(null);
	const dragHost = $derived(drag?.started && drag.kind === "host" ? { alias: drag.id, pinned: drag.pinned } : null);
	const dragFolder = $derived(drag?.started && drag.kind === "folder" ? drag.id : null);

	/** Hosts with open tabs: in the activity style they sit in the Open block on top and leave
	 *  their section meanwhile, so no host shows twice. A filter still finds them in place. */
	const hidden = $derived(
		settings.sidebarStyle === "activity" && !filtering ? new Set(ws.tabs.map((t) => t.alias)) : new Set<string>(),
	);

	/** list (the shown hosts of s, in their new order) with the hidden hosts put back in their
	 *  old places, so saving an order never drops or moves an open host. */
	function withHidden(s: Section, list: string[]): string[] {
		const all = ws.hosts
			.filter((h) => (s.pinned ? h.pinned : !h.pinned && (h.group ?? "").trim() === s.folder))
			.sort((a, b) => byMode(a, b, s.pinned))
			.map((h) => h.alias);
		if (!all.some((a) => hidden.has(a))) return list;
		const rest = [...list];
		const out: string[] = [];
		for (const a of all) {
			if (hidden.has(a)) out.push(a);
			else if (rest.length) out.push(rest.shift()!);
		}
		return [...out, ...rest];
	}

	const baseSections = $derived.by<Section[]>(() => {
		const ranked: { host: Host; m: Match }[] = [];
		for (const host of ws.hosts) {
			if (hidden.has(host.alias)) continue;
			const m = matchHost(host, q);
			if (m) ranked.push({ host, m });
		}
		const sortIn = (list: { host: Host; m: Match }[], pinned: boolean) =>
			list.sort((a, b) => a.m.rank - b.m.rank || byMode(a.host, b.host, pinned));

		const out: Section[] = [];
		const pinned = sortIn(
			ranked.filter((r) => r.host.pinned),
			true,
		);
		if (pinned.length) {
			out.push({
				key: "pinned",
				title: "Pinned",
				pinned: true,
				folder: null,
				items: pinned.map((r) => ({ host: r.host, hit: r.m.alias })),
			});
		}

		const groups = new Map<string, { host: Host; m: Match }[]>();
		for (const r of ranked) {
			if (r.host.pinned) continue;
			const g = (r.host.group ?? "").trim();
			const list = groups.get(g);
			if (list) list.push(r);
			else groups.set(g, [r]);
		}
		// Folders in manual order, or by name; empty folders stay (FOLD-03) unless filtering.
		const extra = [...groups.keys()].filter((g) => g && !ws.folders.includes(g)).sort((a, b) => a.localeCompare(b));
		const names =
			mode === "manual" ? [...ws.folders, ...extra] : [...ws.folders, ...extra].sort((a, b) => a.localeCompare(b));
		for (const name of names) {
			const list = groups.get(name) ?? [];
			if (filtering && !list.length) continue;
			out.push({
				key: `g:${name}`,
				title: name,
				pinned: false,
				folder: name,
				items: sortIn(list, false).map((r) => ({ host: r.host, hit: r.m.alias })),
			});
		}
		// The hosts without a folder come last; while a host is dragged the section shows even
		// when empty, so a host can be taken out of its folder.
		const loose = groups.get("") ?? [];
		if (loose.length || (dragHost && !dragHost.pinned && names.length)) {
			out.push({
				key: "g:",
				title: "Hosts",
				pinned: false,
				folder: "",
				items: sortIn(loose, false).map((r) => ({ host: r.host, hit: r.m.alias })),
			});
		}
		return out;
	});

	/** The sections as shown: while dragging, with the dragged host or folder already at its
	 *  target, marked as the ghost (the gap the overlay lands in). */
	const sections = $derived.by<Section[]>(() => {
		const d = drag;
		const base = baseSections;
		if (!d?.started || !d.target) return base;
		const t = d.target;
		if (d.kind === "host") {
			let item: Item | undefined;
			const out = base.map((s) => {
				const i = s.items.findIndex((x) => x.host.alias === d.id);
				if (i < 0) return s;
				item = s.items[i];
				return { ...s, items: s.items.filter((_, j) => j !== i) };
			});
			const at = out.findIndex((s) => s.key === t.key);
			if (!item || at < 0) return base;
			const items = [...out[at].items];
			items.splice(Math.min(t.index, items.length), 0, { ...item, ghost: true });
			out[at] = { ...out[at], items };
			return out;
		}
		const folders = base.filter((s) => s.folder);
		const dragged = folders.find((s) => s.folder === d.id);
		if (!dragged) return base;
		const others = folders.filter((s) => s !== dragged);
		others.splice(Math.min(t.index, others.length), 0, { ...dragged, ghost: true });
		return [...base.filter((s) => s.pinned), ...others, ...base.filter((s) => s.folder === "")];
	});

	/** Folder names in the order shown. */
	const folderNames = $derived(sections.flatMap((s) => (s.folder ? [s.folder] : [])));
	const baseFolderNames = $derived(baseSections.flatMap((s) => (s.folder ? [s.folder] : [])));

	/** The whole list as shown, to keep as the manual order when leaving another sort (FOLD-34). */
	function screenOrder(): { folders: string[]; pinned: string[]; groups: Record<string, string[]> } {
		const groups: Record<string, string[]> = {};
		// Pinned is gone from sections when all its hosts are open; it still keeps their order.
		let pinned = withHidden({ key: "pinned", title: "Pinned", pinned: true, folder: null, items: [] }, []);
		for (const s of sections) {
			const aliases = withHidden(s, s.items.map((i) => i.host.alias));
			if (s.pinned) pinned = aliases;
			else if (s.folder !== null) groups[s.folder] = aliases;
		}
		return { folders: [...folderNames], pinned, groups };
	}

	/** Saves an order change; outside manual sort it first keeps the screen order, then
	 *  switches to manual. */
	async function saveOrder(change: { folders?: string[]; pinned?: string[]; group?: [string, string[]] }) {
		const u: { folders?: string[]; pinned?: string[]; groups?: Record<string, string[]> } =
			mode === "manual" ? {} : screenOrder();
		if (change.folders) u.folders = change.folders;
		if (change.pinned) u.pinned = change.pinned;
		if (change.group) {
			const [folder, aliases] = change.group;
			const groups = { ...(u.groups ?? {}) };
			// A moved host must not be pulled back by its old folder's list.
			for (const k of Object.keys(groups)) groups[k] = groups[k].filter((a) => !aliases.includes(a));
			groups[folder] = aliases;
			u.groups = groups;
		}
		const ok = await ws.applyOrder(u);
		if (ok && mode !== "manual") settings.set({ hostSort: "manual" });
	}

	const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

	/** Saves section s as holding list, in that order; nothing when that is how it already is. */
	async function saveSection(s: Section, list: string[]) {
		const before = baseSections.find((x) => x.key === s.key)?.items.map((i) => i.host.alias) ?? [];
		if (same(before, list)) return;
		list = withHidden(s, list);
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

	/** Layout top inside the list, ignoring transforms, so a flip in progress cannot make the
	 *  target flicker. */
	function topIn(el: HTMLElement): number {
		let t = 0;
		let e: HTMLElement | null = el;
		while (e && e !== listEl) {
			t += e.offsetTop;
			e = e.offsetParent as HTMLElement | null;
		}
		return t;
	}

	/** Where the dragged item would land, measured as if it were not in the list. */
	function hitTest(d: Drag): { key: string; index: number } | null {
		if (!listEl) return null;
		const cy = d.y - d.grabY + d.h / 2 - listEl.getBoundingClientRect().top;
		const ghost = listEl.querySelector<HTMLElement>("[data-ghost]");
		const gTop = ghost ? topIn(ghost) : Infinity;
		const gap = d.kind === "host" ? d.h + 2 : d.h + 8;
		const adj = (el: HTMLElement) => {
			const t = topIn(el);
			return t > gTop ? t - gap : t;
		};
		const wrap = (key: string) => listEl?.querySelector<HTMLElement>(`[data-sec="${CSS.escape(key)}"]`);

		if (d.kind === "folder") {
			let index = 0;
			for (const name of folderNames) {
				if (name === d.id) continue;
				const w = wrap(`g:${name}`);
				if (w && adj(w) + w.offsetHeight / 2 < cy) index++;
			}
			return { key: "folders", index };
		}

		// Pinned hosts stay in Pinned, the others out of it.
		const allowed = sections.filter((s) => s.pinned === d.pinned);
		if (!allowed.length) return null;
		let s = allowed[0];
		for (const c of allowed) {
			const w = wrap(c.key);
			if (w && adj(w) <= cy) s = c;
		}
		const others = s.items.filter((i) => i.host.alias !== d.id);
		// A collapsed folder takes the host at its end (FOLD-36).
		if (isCollapsed(s.key)) return { key: s.key, index: others.length };
		let index = 0;
		for (const it of others) {
			const el = listEl.querySelector<HTMLElement>(`[data-alias="${CSS.escape(it.host.alias)}"]`);
			if (el && adj(el) + el.offsetHeight / 2 < cy) index++;
		}
		return { key: s.key, index };
	}

	let raf = 0;
	/** A new target counts only once two frames agree, so a layout that reacts to the target
	 *  cannot make it flip back and forth. */
	let candidate: { key: string; index: number } | null = null;

	/** Per frame while dragging: scroll near the edges, then move the target. */
	function frame() {
		raf = 0;
		const d = drag;
		if (!d?.started || d.landing || d.saving) return;
		if (scrollEl) {
			const r = scrollEl.getBoundingClientRect();
			const edge = 40;
			let v = 0;
			if (d.y < r.top + edge) v = -Math.ceil((r.top + edge - d.y) / 3);
			else if (d.y > r.bottom - edge) v = Math.ceil((d.y - (r.bottom - edge)) / 3);
			if (v) scrollEl.scrollTop += v;
		}
		const t = hitTest(d);
		if (t && (t.key !== d.target?.key || t.index !== d.target?.index)) {
			if (candidate && candidate.key === t.key && candidate.index === t.index) d.target = t;
			candidate = t;
		} else candidate = null;
		raf = requestAnimationFrame(frame);
	}

	function press(e: PointerEvent, kind: "host" | "folder", id: string, pinned: boolean) {
		if (e.button !== 0 || !canDrag || drag) return;
		// The row's own buttons (the ⋯ menu) keep their click.
		if (kind === "host" && (e.target as HTMLElement).closest("button")) return;
		drag = {
			kind,
			id,
			pinned,
			el: e.currentTarget as HTMLElement,
			startX: e.clientX,
			startY: e.clientY,
			x: e.clientX,
			y: e.clientY,
			grabX: 0,
			grabY: 0,
			w: 0,
			h: 0,
			started: false,
			target: null,
			landing: null,
			saving: false,
		};
		window.addEventListener("pointermove", onPointerMove);
		window.addEventListener("pointerup", onPointerUp);
		window.addEventListener("pointercancel", cancelDrag);
		window.addEventListener("keydown", onDragKey, true);
		window.addEventListener("blur", cancelDrag);
	}

	function stopListening() {
		window.removeEventListener("pointermove", onPointerMove);
		window.removeEventListener("pointerup", onPointerUp);
		window.removeEventListener("pointercancel", cancelDrag);
		window.removeEventListener("keydown", onDragKey, true);
		window.removeEventListener("blur", cancelDrag);
		if (raf) cancelAnimationFrame(raf);
		raf = 0;
		candidate = null;
		document.body.style.userSelect = "";
		document.body.style.cursor = "";
	}

	function onPointerMove(e: PointerEvent) {
		const d = drag;
		if (!d || d.landing || d.saving) return;
		d.x = e.clientX;
		d.y = e.clientY;
		if (!d.started) {
			if (Math.hypot(d.x - d.startX, d.y - d.startY) < 5) return;
			const r = d.el.getBoundingClientRect();
			d.grabX = d.startX - r.left;
			d.grabY = d.startY - r.top;
			d.w = r.width;
			d.h = r.height;
			document.body.style.userSelect = "none";
			document.body.style.cursor = "grabbing";
			getSelection()?.removeAllRanges();
			if (d.kind === "folder") {
				d.target = { key: "folders", index: Math.max(0, baseFolderNames.indexOf(d.id)) };
			} else {
				const s = baseSections.find((x) => x.items.some((i) => i.host.alias === d.id));
				if (!s) return cancelDrag();
				d.target = { key: s.key, index: s.items.findIndex((i) => i.host.alias === d.id) };
			}
			d.started = true;
		}
		if (!raf) raf = requestAnimationFrame(frame);
	}

	/** A drag ends in a click on whatever is under the pointer; that click must not count. */
	function swallowClick() {
		const stop = (e: Event) => {
			e.stopPropagation();
			e.preventDefault();
		};
		window.addEventListener("click", stop, { capture: true, once: true });
		setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
	}

	async function onPointerUp() {
		const d = drag;
		stopListening();
		if (!d) return;
		if (!d.started) {
			drag = null;
			return;
		}
		swallowClick();
		// Settle the overlay into the gap, then save while the preview holds the new order.
		const r = listEl?.querySelector<HTMLElement>("[data-ghost]")?.getBoundingClientRect();
		if (r && !reduce) {
			d.landing = { x: r.left, y: r.top };
			await new Promise((ok) => setTimeout(ok, 150));
		}
		d.saving = true;
		try {
			if (d.kind === "folder") await placeFolder(d.id, d.target?.index ?? 0);
			else {
				const s = sections.find((x) => x.key === d.target?.key);
				if (s) await saveSection(s, s.items.map((i) => i.host.alias));
			}
		} finally {
			if (drag === d) drag = null;
		}
	}

	function cancelDrag() {
		stopListening();
		if (drag && !drag.saving) drag = null;
	}

	function onDragKey(e: KeyboardEvent) {
		if (e.key !== "Escape" || !drag?.started) return;
		e.preventDefault();
		e.stopPropagation();
		cancelDrag();
	}

	$effect(() => () => stopListening());

	/** Heading attributes: folders drag and have a menu. */
	function headerAttrs(s: Section): Record<string, unknown> {
		return {
			"data-folder": s.folder || undefined,
			onpointerdown: (e: PointerEvent) => {
				if (s.folder) press(e, "folder", s.folder, false);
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
	let folderMenu = $state<{ name: string; x: number; y: number } | null>(null);
	let folderMenuOpen = $state(false);
	/** The folder whose jump host dialog is open. */
	let jumpFolder = $state<string | null>(null);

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
		return dragFolder !== null || (!filtering && collapsed.includes(key));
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
<div class="flex h-full min-h-0 flex-col text-sm" {onkeydown}>
	<!-- Header -->
	<div class="flex h-9 shrink-0 items-center gap-2 px-3">
		<span class="section-label">Hosts</span>
		<span class="measured text-[10px] text-muted-foreground/60">{ws.hosts.length}</span>
		<div class="ml-auto flex items-center gap-0.5">
			<IconButton label="Import ~/.ssh/config" size="icon-xs" class="text-muted-foreground hover:bg-hover hover:text-foreground" onclick={() => void ws.importConfig()}>
				<DownloadIcon />
			</IconButton>
			<IconButton label="New folder" size="icon-xs" class="text-muted-foreground hover:bg-hover hover:text-foreground" onclick={() => (creating = { forAlias: null })}>
				<FolderPlusIcon />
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
			class={cn("relative", drag?.started && "cursor-grabbing select-none")}
		>
			{#if creating}
				<div class="mb-2 flex h-6 items-center gap-1.5 px-2">
					<FolderPlusIcon class="size-3.5 shrink-0 text-muted-foreground" />
					<input
						use:focusSelect
						class="h-6 min-w-0 flex-1 rounded-sm bg-foreground/[0.06] px-1.5 text-[12px] text-foreground outline-none ring-1 ring-signal/40"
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
					<div
						class={cn("relative", s.ghost && "rounded-md bg-foreground/[0.05] outline-1 -outline-offset-1 outline-foreground/15 outline-dashed [&>*]:opacity-0")}
						data-sec={s.key}
						data-ghost={s.ghost || undefined}
						animate:flip={{ duration: reduce ? 0 : 200 }}
					>
					{#snippet renameHeader()}
						<div class="flex h-6 items-center gap-1.5 px-2">
							<input
								use:focusSelect
								value={s.folder}
								class="h-6 min-w-0 flex-1 rounded-sm bg-foreground/[0.06] px-1.5 text-[12px] text-foreground outline-none ring-1 ring-signal/40"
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
							"h-6 gap-1 rounded-md px-2 tracking-[0.08em] text-muted-foreground/80",
							// A collapsed folder that would take the dragged host lights up.
							dragHost && drag?.target?.key === s.key && isCollapsed(s.key) && "bg-signal/10 text-foreground",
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
									class="measured min-w-0 truncate text-[10px] font-normal tracking-normal normal-case text-muted-foreground/60"
									title="Hosts in this folder connect through {jump} unless they set their own ProxyJump"
								>via {jump}</span>
							{/if}
							<span class="measured ml-auto text-[10px] font-normal tabular-nums normal-case text-muted-foreground/60">{s.items.length}</span>
						{/snippet}
						<div class="flex flex-col gap-0.5">
							<!-- Hidden while a host is dragged: it would come and go as the gap moves and
							     shift the list under the pointer. An empty folder's heading still takes the host. -->
							{#if !s.items.length && !dragHost}
								<div class="rounded-md px-2.5 py-1 text-[11.5px] text-muted-foreground/50">
									{#if !s.folder}Drop here to take a host out of its folder{:else if ws.hosts.some((x) => x.pinned && (x.group ?? "").trim() === s.folder)}Only pinned hosts{:else}Empty – drag hosts here{/if}
								</div>
							{/if}
							{#each s.items as { host: h, hit, ghost } (h.alias)}
								{@const selected = ws.selected === h.alias}
								{@const saved = ws.tunnels[h.alias] ?? []}
								{@const up = saved.filter((t) => t.running)}
								{@const failed = ws.failedTunnels(h.alias)}
								{@const connected = asStatus(ws.statuses[h.alias]) === "connected"}
								{@const idle = asStatus(ws.statuses[h.alias]) === "idle"}
								{@const side = slotText(h, settings.hostRowSide)}
								{@const second = slotText(h, settings.hostRowSecond)}
								<!-- Options take no focus; the listbox handles the keys (arrows, j/k, Enter). -->
								<!-- svelte-ignore a11y_click_events_have_key_events -->
								<div
									animate:flip={{ duration: reduce ? 0 : 200 }}
									onpointerdown={(e) => press(e, "host", h.alias, h.pinned)}
									data-ghost={ghost || undefined}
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
										// The gap the dragged row will land in.
										ghost && "bg-foreground/[0.05] shadow-none outline-1 -outline-offset-1 outline-foreground/15 outline-dashed ring-0 [&>*]:opacity-0",
									)}
									onclick={() => {
										tabCursorId = null;
										ws.select(h.alias);
										listEl?.focus();
									}}
									ondblclick={() => void ws.open(h.alias)}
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
													"min-w-0 truncate text-[13px] [font-variant-numeric:tabular-nums]",
													connected || selected ? "font-medium text-foreground" : "text-ink-2 group-hover:text-foreground",
												)}
											>
												{#each runs(h.alias, hit) as r, ri (ri)}{#if r.hit}<span class="text-signal-text">{r.text}</span>{:else}{r.text}{/if}{/each}
											</span>
											{#if settings.colorFor(h.alias, h.group)}
												{@const color = settings.colorFor(h.alias, h.group)!}
												<span
													class="-ml-1 size-2 shrink-0 rounded-full"
													style:background={tabColorValue(color)}
													role="img"
													aria-label="Tab colour {tabColorLabel(color)}"
													title="Tab colour: {tabColorLabel(color)}{settings.hostColor[h.alias] ? '' : ' (from its folder)'}"
												></span>
											{/if}
											<!-- The host's tunnels: the ports that are up, a warning for one that failed, else a dim ⇄.
											     Always there on a host that has tunnels, is connected or is selected, on hover elsewhere,
											     and right after the alias so it stays put when hovering swaps the side text for the buttons. -->
											<button
												type="button"
												tabindex={-1}
												data-tunnels-entry
												class={cn(
													"measured -mx-1 h-5 shrink-0 items-center gap-1 rounded-[var(--radius-chip)] px-1 text-[10.5px] transition-colors duration-(--dur-micro) hover:bg-foreground/[0.08] focus-visible:inline-flex",
													saved.length || connected || selected ? "inline-flex" : "hidden group-hover:inline-flex",
													up.length ? "text-cool" : "text-muted-foreground/60 hover:text-foreground",
												)}
												title={saved.length ? tunnelTip(h.alias) : "Add a tunnel (port forward)"}
												aria-label={saved.length
													? `Tunnels on ${h.alias}: ${up.length} of ${saved.length} running${failed.length ? `, ${failed.length} failed` : ""}`
													: `Add a tunnel to ${h.alias}`}
												onclick={(e) => {
													e.stopPropagation();
													ws.showTunnels(h.alias);
												}}
												ondblclick={(e) => e.stopPropagation()}
											>
												<ArrowLeftRightIcon class="size-3" aria-hidden="true" />
												{#if up.length}
													<span>{up.slice(0, MARKER_PORTS).map(tunnelPort).join(" ")}{#if up.length > MARKER_PORTS}<span class="ml-1 opacity-70">+{up.length - MARKER_PORTS}</span>{/if}</span>
												{/if}
												{#if failed.length}<TriangleAlertIcon class="size-3 text-bad" aria-hidden="true" />{/if}
											</button>
											<span class="min-w-0 flex-1" aria-hidden="true"></span>
											{#if side}
												<span class="measured max-w-[45%] shrink truncate text-right text-[11.5px] text-muted-foreground/70 group-hover:hidden">{side}</span>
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
					</div>
				{/each}
			{/if}
		</div>
	</div>
</div>

<!-- The dragged row or folder heading, lifted and following the pointer; on release it
     settles into the gap the list opened for it. -->
{#if drag?.started && !drag.saving}
	{@const d = drag}
	{@const h = d.kind === "host" ? ws.hosts.find((x) => x.alias === d.id) : undefined}
	<div
		class="pointer-events-none fixed top-0 left-0 z-50"
		style:width="{d.w}px"
		style:transform="translate3d({d.landing?.x ?? d.x - d.grabX}px, {d.landing?.y ?? d.y - d.grabY}px, 0)"
		style:transition={d.landing ? "transform 150ms var(--ease-out)" : "none"}
	>
		<div
			class={cn(
				"flex items-start gap-2.5 rounded-md bg-popover/95 ring-1 ring-foreground/10 backdrop-blur-sm transition-[scale,box-shadow] duration-150",
				d.landing ? "scale-100 shadow-(--shadow-raise)" : "scale-[1.03] shadow-lg",
				d.kind === "host" ? "px-2.5 py-1" : "h-6 px-2",
			)}
		>
			{#if h}
				<span class="flex h-6 shrink-0 items-center"><StatusDot status={ws.statuses[h.alias]} /></span>
				{@const side = slotText(h, settings.hostRowSide)}
				{@const second = slotText(h, settings.hostRowSecond)}
				<!-- Same lines as the row, so it fits the gap it lands in. -->
				<div class="flex min-w-0 flex-1 flex-col">
					<div class="flex h-6 min-w-0 items-center gap-2.5">
						<span class="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{h.alias}</span>
						{#if side}<span class="measured max-w-[45%] shrink truncate text-right text-[11.5px] text-muted-foreground/70">{side}</span>{/if}
					</div>
					{#if second}<span class="-mt-0.5 truncate pb-0.5 text-[11.5px] leading-tight text-muted-foreground/70">{second}</span>{/if}
				</div>
			{:else}
				<span class="section-label min-w-0 truncate tracking-[0.08em] text-foreground">{d.id}</span>
			{/if}
		</div>
	</div>
{/if}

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
	<DropdownMenu.Content class="w-52" align="start" onCloseAutoFocus={(e) => creating && e.preventDefault()}>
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
			<DropdownMenu.Item onSelect={() => ws.showTunnels(h.alias)}>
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
			<DropdownMenu.Item onSelect={() => (creating = { forAlias: h.alias })}>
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

<!-- Folder heading menu. -->
<DropdownMenu.Root bind:open={folderMenuOpen}>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<span
				{...props}
				aria-hidden="true"
				tabindex="-1"
				class="pointer-events-none fixed size-px"
				style:left="{folderMenu?.x ?? 0}px"
				style:top="{folderMenu?.y ?? 0}px"
			></span>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content class="w-44" align="start" onCloseAutoFocus={(e) => (renaming || jumpFolder !== null) && e.preventDefault()}>
		{#if folderMenu}
			{@const name = folderMenu.name}
			<DropdownMenu.Item onSelect={() => (renaming = name)}>
				<PencilIcon />
				Rename
			</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => (jumpFolder = name)}>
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

<FolderJumpDialog bind:folder={jumpFolder} />
