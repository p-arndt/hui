<script lang="ts">
	// Rebinding: every action's direct shortcuts and leader keys, recorded by pressing them.
	// While a recorder listens, keys.recording keeps the app from also acting on the keys.
	import PlusIcon from "@lucide/svelte/icons/plus";
	import XIcon from "@lucide/svelte/icons/x";
	import FileJsonIcon from "@lucide/svelte/icons/file-json";
	import LockIcon from "@lucide/svelte/icons/lock";
	import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
	import { Button } from "$lib/components/ui/button";
	import { Switch } from "$lib/components/ui/switch";
	import { keys, LEADER_ID, LEADER_DEFAULT, type Action } from "$lib/keys.svelte";
	import { settings, type ShortcutOverride } from "$lib/state/settings.svelte";
	import { keybindings } from "$lib/state/keybindings.svelte";
	import Segmented from "$lib/components/common/Segmented.svelte";
	import { PICKER_ID } from "$lib/keybindings-file";
	import { chordKeyFromEvent, comboFromEvent, comboProblem, formatCombo } from "$lib/combo";

	/** Another page asks for a shortcut of this action to be recorded. */
	let { recordId = $bindable(null) }: { recordId?: string | null } = $props();
	$effect(() => {
		if (!recordId) return;
		start(recordId, "keys");
		recordId = null;
	});

	type Kind = "keys" | "chord";

	/** The keys that are not rebindable, listed so the table shows the whole keyboard. */
	const BUILT_IN: { label: string; where: string; note?: string; keys: string[]; chord?: string[] }[] = [
		{ label: "Back to the hosts", where: "from a terminal", note: "The first Esc still reaches the shell.", keys: ["Esc Esc"] },
		{ label: "Tab n", where: "focused group", keys: ["Alt+1…9"], chord: ["1…9"] },
		{ label: "Copy", where: "in a terminal", note: "Ctrl+C copies too while text is selected.", keys: ["Ctrl+Shift+C"] },
		{ label: "Paste", where: "in a terminal", keys: ["Ctrl+Shift+V", "Ctrl+V"] },
		{ label: "Save", where: "in the editor", note: ":w saves too in vim mode.", keys: ["Ctrl+S"] },
		{ label: "Move in lists", where: "with vim keys on", note: "Host list, file tree and palette.", keys: ["j", "k", "h", "l", "gg", "G"] },
		{ label: "Filter the hosts", where: "in the host list", keys: ["/"] },
	];
	const fixedChip =
		"inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-dashed border-foreground/14 px-1.5 text-[11.5px] leading-none text-muted-foreground";
	type View = "table" | "json";
	const VIEWS: { value: View; label: string }[] = [
		{ value: "table", label: "Table" },
		{ value: "json", label: "JSON" },
	];
	let view = $state<View>("table");
	/** The editor, with completion for ids, keys and fields, and the parser's complaints underlined in place. */
	const loadEditor = async () => {
		const [{ default: CodeEditor }, { keybindingsEditing }] = await Promise.all([
			import("$lib/components/files/CodeEditor.svelte"),
			import("$lib/keybindings-editor"),
		]);
		return { CodeEditor, extensions: keybindingsEditing() };
	};
	let dirty = $state(false);
	/** What the JSON editor shows. An outside edit replaces it only while nothing is unsaved. */
	let jsonText = $state(keybindings.text);
	$effect(() => {
		const t = keybindings.text;
		if (!dirty) jsonText = t;
	});

	/** Which recorder is listening: an action id and the kind of binding it adds. */
	let listening = $state<{ id: string; kind: Kind } | null>(null);
	let problem = $state<{ id: string; text: string } | null>(null);

	const GROUPS = ["App", "Tabs", "Hosts", "Layout"] as const;
	const nameOf = (id: string) => (id === LEADER_ID ? "Leader" : (keys.actions.find((a) => a.id === id)?.label ?? id));
	const defaultsOf = (id: string, kind: Kind): string[] =>
		id === LEADER_ID ? (kind === "keys" ? LEADER_DEFAULT : []) : (keys.actions.find((a) => a.id === id)?.[kind] ?? []);
	const bound = (id: string, kind: Kind) => (kind === "keys" ? keys.keysOf(id) : keys.chordOf(id));
	const changed = (id: string) => !!settings.shortcuts[id];
	const leaderOn = $derived(keys.keysOf(LEADER_ID).length > 0);
	/** One column template for the header and every row, so they line up; no leader column when it is off. */
	const cols = $derived(leaderOn ? "grid-cols-[9rem_1fr_7rem_1.5rem]" : "grid-cols-[9rem_1fr_1.5rem]");

	/** Stores list as id's kind, dropping the override when it matches the default again. */
	function save(id: string, kind: Kind, list: string[]) {
		const next: Record<string, ShortcutOverride> = { ...settings.shortcuts };
		const o: ShortcutOverride = { ...next[id] };
		const same = list.length === defaultsOf(id, kind).length && list.every((k, i) => k === defaultsOf(id, kind)[i]);
		if (same) delete o[kind];
		else o[kind] = list;
		if (o.keys || o.chord) next[id] = o;
		else delete next[id];
		settings.set({ shortcuts: next });
	}

	function remove(id: string, kind: Kind, k: string) {
		save(id, kind, bound(id, kind).filter((x) => x !== k));
	}

	function reset(id: string) {
		const next = { ...settings.shortcuts };
		delete next[id];
		settings.set({ shortcuts: next });
		if (problem?.id === id) problem = null;
	}

	function resetAll() {
		settings.set({ shortcuts: {} });
		problem = null;
	}

	/** Who else has k bound, as an action name, or null. */
	function takenBy(id: string, kind: Kind, k: string): string | null {
		const ids = [LEADER_ID, ...keys.actions.map((a) => a.id)];
		for (const other of ids) {
			if (other === id) continue;
			// The leader and the direct shortcuts share one space; leader keys are their own.
			if (kind === "keys" && keys.keysOf(other).includes(k)) return nameOf(other);
			if (kind === "chord" && keys.chordOf(other).includes(k)) return nameOf(other);
		}
		return null;
	}

	function start(id: string, kind: Kind) {
		listening = { id, kind };
		problem = null;
		keys.recording = true;
	}

	/** The recorder takes focus as it appears: it only hears keys while focused, and blur ends it. */
	function grab(node: HTMLElement) {
		node.focus();
		// Focus did not land (another element kept it): give the keyboard back rather than leave
		// the app's shortcuts suspended behind a recorder nobody can type into.
		if (document.activeElement !== node) stop();
	}

	function stop() {
		listening = null;
		keys.recording = false;
	}

	function onRecordKey(e: KeyboardEvent) {
		const l = listening;
		if (!l) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
			stop();
			return;
		}
		const k = l.kind === "keys" ? comboFromEvent(e) : chordKeyFromEvent(e);
		if (!k) return; // a modifier on its own: keep listening for the rest of the combo
		const label = l.kind === "keys" ? formatCombo(k) : k;

		const why = l.kind === "keys" ? comboProblem(k, { leader: l.id === LEADER_ID, global: l.id === PICKER_ID }) : null;
		const other = why ? null : takenBy(l.id, l.kind, k);
		stop();
		if (why) {
			problem = { id: l.id, text: why };
			return;
		}
		if (other) {
			problem = { id: l.id, text: `${label} is already ${other}. Remove it there first.` };
			return;
		}
		const list = bound(l.id, l.kind);
		// The leader is one key; everything else may have several.
		save(l.id, l.kind, l.id === LEADER_ID ? [k] : list.includes(k) ? list : [...list, k]);
	}
</script>

{#snippet chips(id: string, kind: Kind)}
	{@const list = bound(id, kind)}
	{#each list as k (k)}
		{@const text = kind === "keys" ? formatCombo(k) : k}
		<span
			class="group/chip relative inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-foreground/7 px-1.5 text-[11.5px] leading-none text-foreground shadow-[inset_0_-1px_0_var(--color-rule)]"
		>
			{text}
			<!-- Floats over the corner, so it takes no room until it is wanted. -->
			<button
				type="button"
				class="absolute -top-1.5 -right-1.5 grid size-3.5 place-items-center rounded-full bg-popover text-muted-foreground ring-1 ring-foreground/10 opacity-0 transition-opacity duration-(--dur-micro) group-hover/chip:opacity-100 hover:text-foreground focus-visible:opacity-100"
				aria-label="Remove {text} from {nameOf(id)}"
				onclick={() => remove(id, kind, k)}
			>
				<XIcon class="size-2" />
			</button>
		</span>
	{/each}
	{#if listening?.id === id && listening.kind === kind}
		<button
			type="button"
			{@attach grab}
			class="inline-flex h-6 items-center gap-1.5 rounded-md border border-dashed border-signal px-2 text-[11.5px] text-foreground outline-none"
			onkeydown={onRecordKey}
			onblur={stop}
		>
			<span class="size-1.5 animate-pulse rounded-full bg-signal" aria-hidden="true"></span>
			{kind === "keys" ? "Press keys" : "Press a key"}
			<span class="text-muted-foreground">· Esc</span>
		</button>
	{:else if !(id === LEADER_ID && list.length)}
		<button
			type="button"
			class={[
				"size-6 place-items-center rounded-md text-muted-foreground hover:bg-foreground/7 hover:text-foreground",
				list.length ? "hidden group-hover/row:grid group-focus-within/row:grid" : "grid opacity-50 group-hover/row:opacity-100",
			]}
			aria-label="Add a {kind === 'keys' ? 'shortcut' : 'leader key'} to {nameOf(id)}"
			title={kind === "keys" ? "Add a shortcut" : "Add a key after the leader"}
			onclick={() => start(id, kind)}
		>
			<PlusIcon class="size-3.5" />
		</button>
	{/if}
{/snippet}

{#snippet problemLine(id: string)}
	{#if problem?.id === id}
		<p class="px-4 pb-2 text-xs text-bad" role="alert">{problem.text}</p>
	{/if}
{/snippet}

<!-- min-w-0 all the way down: a flex item is at least as wide as its content, so one long line in
     the JSON editor would otherwise push the whole section past the dialog's edge. -->
<section class="flex min-w-0 flex-col gap-3">
	<div class="flex items-center gap-3">
		<h3 class="flex-1 text-[15px] leading-none font-semibold tracking-[-0.01em] text-foreground">Shortcuts</h3>
		{#if view === "table"}
			<Button variant="ghost" size="sm" class="h-7 shrink-0 px-2 text-xs" disabled={!Object.keys(settings.shortcuts).length} onclick={resetAll}>
				Reset all
			</Button>
		{/if}
		<Segmented class="w-44" label="Edit shortcuts as" options={VIEWS} value={view} onchange={(v: View) => (view = v)} />
	</div>

	{#if keybindings.error || keybindings.problems.length}
		<div class="rounded-xl bg-bad/7 px-4 py-2.5 text-xs ring-1 ring-bad/30" role="alert">
			{#if keybindings.error}<p class="text-bad">{keybindings.error}</p>{/if}
			{#if keybindings.problems.length}
				<p class="text-foreground">keybindings.json: these entries were skipped, the rest apply.</p>
				<ul class="mt-1 list-disc pl-4 text-muted-foreground">
					{#each keybindings.problems as p, i (i)}<li class="measured">{p}</li>{/each}
				</ul>
			{/if}
		</div>
	{/if}

	{#if view === "json"}
		<!-- The file itself, in the same editor as remote files. Esc stays here: in vim mode it leaves
		     insert mode, and it must not close Settings on the way. -->
		<div
			class="flex h-[clamp(16rem,calc(100vh-27rem),56rem)] min-w-0 flex-col overflow-hidden rounded-xl bg-foreground/3.5 ring-1 ring-foreground/4"
			role="presentation"
			onkeydown={(e) => e.key === "Escape" && e.stopPropagation()}
		>
			<div class="flex h-9 shrink-0 items-center gap-2 border-b border-foreground/6 px-3 text-xs text-muted-foreground">
				<FileJsonIcon class="size-3.5" />
				<span class="measured min-w-0 truncate" title={keybindings.path}>{keybindings.path || "keybindings.json"}</span>
				{#if dirty}<span class="size-1.5 shrink-0 rounded-full bg-signal" title="Unsaved"></span>{/if}
				<span class="ml-auto shrink-0">{dirty ? "Ctrl+S saves" : "Saved · applies right away"}</span>
				<Button variant="ghost" size="sm" class="h-6 shrink-0 px-2 text-xs" onclick={() => void keybindings.open()}>Open externally</Button>
			</div>
			<div class="min-h-0 min-w-0 flex-1">
				<!-- .jsonc for the highlighting: comments are fine in this file. -->
				{#await loadEditor() then { CodeEditor, extensions }}
					<CodeEditor
						value={jsonText}
						filename="keybindings.jsonc"
						vimMode={settings.vimMode}
						fontSize={settings.fontSize}
						lineWrap
						{extensions}
						ondirty={(d) => (dirty = d)}
						onsave={(text) => keybindings.saveText(text)}
					/>
				{/await}
			</div>
		</div>
	{:else}
		<!-- The leader is an extra, not a requirement: every action can have a shortcut of its own. -->
		<div class="rounded-xl bg-foreground/3.5 ring-1 ring-foreground/4">
			<div class="group/row flex min-h-14 items-center gap-6 px-4 py-3">
				<div class="min-w-0 flex-1">
					<div class="text-[13px] text-foreground">Leader key <span class="measured ml-1 text-[11px] text-muted-foreground">leader</span></div>
					<p class="mt-0.5 text-[12px] leading-snug text-muted-foreground">
						Optional. Press it, then one key, as in tmux. Off leaves the shortcuts alone.
					</p>
				</div>
				{#if leaderOn}
					<div class="flex items-center gap-1.5">{@render chips(LEADER_ID, "keys")}</div>
					{#if !(listening?.id === LEADER_ID)}
						<Button variant="ghost" size="sm" class="h-6 px-2 text-xs" onclick={() => start(LEADER_ID, "keys")}>Change</Button>
					{/if}
				{/if}
				<Switch
					checked={leaderOn}
					aria-label="Use a leader key"
					onCheckedChange={(on) => (on ? reset(LEADER_ID) : save(LEADER_ID, "keys", []))}
				/>
			</div>
			{@render problemLine(LEADER_ID)}
		</div>

		<div class="overflow-hidden rounded-xl bg-foreground/3.5 ring-1 ring-foreground/4">
			<div class={["grid gap-x-4 px-4 pt-3 pb-1.5 text-[11px] text-muted-foreground/80", cols]}>
				<span>Action</span>
				<span>Shortcut</span>
				{#if leaderOn}<span>Leader, then</span>{/if}
				<span></span>
			</div>
			{#each GROUPS as g (g)}
				<div class="section-label px-4 pt-3 pb-1">{g}</div>
				{#each keys.actions.filter((a: Action) => a.group === g) as a (a.id)}
					<div class={["group/row grid min-h-11 items-center gap-x-4 px-4 py-1.5 transition-colors duration-(--dur-micro) hover:bg-foreground/5", cols]}>
						<div class="min-w-0">
							<div class="flex items-center gap-1.5 text-[13px] leading-tight text-foreground">
								{a.label}
								{#if changed(a.id)}<span class="size-1.5 rounded-full bg-signal" title="Changed from the default"></span>{/if}
							</div>
							<!-- The id is what keybindings.json calls the action. -->
							<div class="measured mt-0.5 truncate text-[10.5px] leading-tight text-muted-foreground/80">{a.id}</div>
						</div>
						<div class="flex flex-wrap items-center gap-1.5">{@render chips(a.id, "keys")}</div>
						{#if leaderOn}<div class="flex flex-wrap items-center gap-1.5">{@render chips(a.id, "chord")}</div>{/if}
						<button
							type="button"
							class="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-foreground/7 hover:text-foreground disabled:invisible"
							aria-label="Reset {a.label} to its default"
							title="Reset to default"
							disabled={!changed(a.id)}
							onclick={() => reset(a.id)}
						>
							<RotateCcwIcon class="size-3.5" />
						</button>
					</div>
					{@render problemLine(a.id)}
				{/each}
			{/each}
			<!-- Shown so the table is the whole keyboard, but not rebindable: see the note below. -->
			<div class="section-label px-4 pt-3 pb-1">Built in</div>
			{#each BUILT_IN as b (b.label)}
				<div class={["grid min-h-10 items-center gap-x-4 px-4 py-1.5", cols]}>
					<div class="min-w-0" title={b.note}>
						<div class="text-[13px] leading-tight text-foreground">{b.label}</div>
						<div class="mt-0.5 truncate text-[10.5px] leading-tight text-muted-foreground/80">{b.where}</div>
					</div>
					<div class="flex flex-wrap items-center gap-1.5">
						{#each b.keys as k (k)}<span class={fixedChip}>{k}</span>{/each}
					</div>
					{#if leaderOn}
						<div class="flex flex-wrap items-center gap-1.5">
							{#each b.chord ?? [] as k (k)}<span class={fixedChip}>{k}</span>{/each}
						</div>
					{/if}
					<span class="grid size-6 place-items-center text-muted-foreground/60" title="Built in, not rebindable"><LockIcon class="size-3" /></span>
				</div>
			{/each}
		</div>

		<p class="px-1 text-[12px] leading-snug text-muted-foreground">
			Shortcuts work inside a terminal too, so they need Ctrl, Alt or a function key; plain Ctrl+letter stays with the
			shell. “Pick a host from any app” works system-wide while hui runs, so choose a key no other app needs. Copy,
			paste, Alt+1…9 and the list keys are fixed. Everything here is kept in keybindings.json; switch to
			JSON to edit it directly.
		</p>
	{/if}
</section>
