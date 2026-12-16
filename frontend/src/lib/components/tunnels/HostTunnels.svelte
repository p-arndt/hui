<script lang="ts" module>
	import type { TunnelMeta } from "$lib/state/settings.svelte";
	import { Forward } from "$bindings/hui/services/models";

	/** A tunnel of a host that does not exist yet; created once the host is saved. */
	export interface PendingTunnel {
		/** Local key for the list; not hop's forward id. */
		key: number;
		forward: Forward;
		meta: TunnelMeta;
	}

	// The open add/edit forms of every mounted instance, so the popover or dialog around them can
	// ask before it closes: Escape closes the form first, and a half-typed tunnel survives a stray click.
	interface OpenForm {
		el: () => HTMLElement | null;
		dirty: () => boolean;
		/** False for a form that opened by itself and is untouched: Escape then closes the surface. */
		escapable: () => boolean;
		close: () => void;
		focus: () => void;
	}
	const openForms = new Set<OpenForm>();

	/** For onEscapeKeydown of the surrounding popover or dialog: closes the focused tunnel form instead. */
	export function escapeTunnelForm(e: KeyboardEvent): void {
		const at = document.activeElement;
		for (const f of openForms) {
			if (f.el()?.contains(at) && f.escapable()) {
				e.preventDefault();
				f.close();
				return;
			}
		}
	}

	/** Whether a tunnel form holds input that closing would throw away. */
	export function tunnelFormDirty(): boolean {
		for (const f of openForms) if (f.dirty()) return true;
		return false;
	}

	/** Focuses the first open tunnel form; false when there is none. */
	export function focusTunnelForm(): boolean {
		for (const f of openForms) {
			f.focus();
			return true;
		}
		return false;
	}

	const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", ""]);

	/** The listening end as the UI shows it: just the port unless it binds something other than loopback. */
	export function bindLabel(f: { bindHost: string; bindPort: number }): string {
		return LOOPBACK.has(f.bindHost) ? String(f.bindPort) : `${f.bindHost}:${f.bindPort}`;
	}
</script>

<script lang="ts">
	// The tunnels of one host: each with its state and start/stop, and the form that adds or edits
	// one in place. Used by the tunnels popover and by the host dialog, so both behave the same.
	// alias null = a host that does not exist yet: the tunnels go into `pending` and the dialog
	// creates them after saving.
	import { tick, untrack, type Snippet } from "svelte";
	import { SvelteSet } from "svelte/reactivity";
	import { toast } from "svelte-sonner";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import PlayIcon from "@lucide/svelte/icons/play";
	import SquareIcon from "@lucide/svelte/icons/square";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import TrashIcon from "@lucide/svelte/icons/trash";
	import LoaderIcon from "@lucide/svelte/icons/loader-circle";
	import { ConnStatus } from "$bindings/hui/services/index";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Badge } from "$lib/components/ui/badge";
	import { Switch } from "$lib/components/ui/switch";
	import Segmented from "$lib/components/common/Segmented.svelte";
	import { ws, errMsg } from "$lib/state/workspace.svelte";
	import { settings, tunnelKey } from "$lib/state/settings.svelte";
	import { cn } from "$lib/utils";

	let {
		alias,
		pending = $bindable([]),
		autoAdd = false,
		heading,
	}: {
		alias: string | null;
		pending?: PendingTunnel[];
		/** Open the form for a new tunnel right away when the host has none. */
		autoAdd?: boolean;
		/** A heading for the list (the host, in a list of several); "Add" then sits on its line. */
		heading?: Snippet;
	} = $props();

	const uid = $props.id();

	type Kind = "local" | "remote";

	interface Row {
		key: number;
		forward: Forward;
		meta: TunnelMeta;
		running: boolean;
		listen: string;
		error: string;
	}

	const KINDS: { value: Kind; label: string }[] = [
		{ value: "local", label: "Local" },
		{ value: "remote", label: "Remote" },
	];

	const rows = $derived.by<Row[]>(() => {
		if (alias === null) {
			return pending.map((p) => ({ key: p.key, forward: p.forward, meta: p.meta, running: false, listen: "", error: "" }));
		}
		const a = alias;
		return (ws.tunnels[a] ?? []).map((t) => ({
			key: t.forward.id,
			forward: t.forward,
			meta: settings.tunnelMetaFor(a, tunnelKey(t.forward)),
			running: t.running,
			listen: t.listen ?? "",
			error: t.error ?? "",
		}));
	});

	const connected = $derived(alias !== null && ws.statuses[alias] === ConnStatus.StatusConnected);
	/** How the form names the two ends. */
	const server = $derived(alias ?? "the server");

	/** Row key being edited, 0 = adding a new one, null = form closed. */
	let formFor = $state<number | null>(null);
	let kind = $state<Kind>("local");
	let name = $state("");
	let bindHost = $state("127.0.0.1");
	let bindPort = $state("");
	let targetHost = $state("localhost");
	let targetPort = $state("");
	let autoStart = $state(false);
	let formError = $state("");
	let invalid = $state<"bindHost" | "bindPort" | "targetHost" | "targetPort" | null>(null);
	let busy = $state(false);
	/** The form's values when it opened, to tell whether anything was typed. */
	let initial = "";
	/** The form opened by itself (autoAdd), not by a click. */
	let autoOpened = $state(false);
	/** Row keys being started or stopped. */
	const working = new SvelteSet<number>();
	let nextKey = 1;

	let formEl = $state<HTMLElement | null>(null);
	let portEl = $state<HTMLInputElement | null>(null);
	let addEl = $state<HTMLButtonElement | null>(null);

	const snapshot = () => JSON.stringify([kind, name, bindHost, bindPort, targetHost, targetPort, autoStart]);

	// While the form is open, the popover or dialog around it can find it (see the module script).
	$effect(() => {
		if (formFor === null) return;
		const entry: OpenForm = {
			el: () => formEl,
			dirty: () => snapshot() !== initial,
			escapable: () => !autoOpened || snapshot() !== initial,
			close: () => closeForm(true),
			focus: () => portEl?.focus(),
		};
		openForms.add(entry);
		return () => void openForms.delete(entry);
	});

	function validPort(s: string): boolean {
		const t = s.trim();
		if (!/^\d+$/.test(t)) return false;
		const n = Number(t);
		return n >= 1 && n <= 65535;
	}

	async function openForm(r: Row | null, auto = false) {
		formFor = r ? r.key : 0;
		autoOpened = auto;
		formError = "";
		invalid = null;
		const f = r?.forward;
		kind = f?.kind === "remote" ? "remote" : "local";
		name = r?.meta.name ?? "";
		bindHost = f?.bindHost ?? "127.0.0.1";
		bindPort = f ? String(f.bindPort) : "";
		targetHost = f?.targetHost ?? "localhost";
		targetPort = f ? String(f.targetPort) : "";
		// Off for a new tunnel: starting on connect is opted into per tunnel.
		autoStart = r ? !!r.meta.autoStart : false;
		initial = snapshot();
		await tick();
		portEl?.focus();
	}

	// A host without tunnels shows the form straight away where that was asked for.
	$effect(() => {
		if (autoAdd) untrack(() => formFor === null && rows.length === 0 && void openForm(null, true));
	});

	function closeForm(refocus = false) {
		formFor = null;
		formError = "";
		invalid = null;
		if (refocus) void tick().then(() => addEl?.focus());
	}

	function fail(field: NonNullable<typeof invalid>, message: string) {
		invalid = field;
		formError = message;
	}

	async function save() {
		if (busy || formFor === null) return;
		formError = "";
		invalid = null;
		const bh = bindHost.trim();
		const th = targetHost.trim();
		if (!bh) return fail("bindHost", "Enter the address to listen on, e.g. 127.0.0.1.");
		if (!validPort(bindPort)) return fail("bindPort", "The listening port must be a number from 1 to 65535.");
		if (!th) return fail("targetHost", "Enter the host to forward to, e.g. localhost.");
		if (!validPort(targetPort)) return fail("targetPort", "The target port must be a number from 1 to 65535.");

		const editing = formFor === 0 ? undefined : rows.find((r) => r.key === formFor);
		const forward = new Forward({
			id: alias !== null && editing ? editing.forward.id : 0,
			kind,
			bindHost: bh,
			bindPort: Number(bindPort),
			targetHost: th,
			targetPort: Number(targetPort),
		});
		const meta: TunnelMeta = { name: name.trim() || undefined, autoStart: autoStart || undefined };

		const key = tunnelKey(forward);
		if (rows.some((r) => r.key !== editing?.key && tunnelKey(r.forward) === key)) {
			return fail("bindPort", `A ${kind} tunnel on ${bh}:${forward.bindPort} already exists.`);
		}

		if (alias === null) {
			pending = editing
				? pending.map((p) => (p.key === editing.key ? { ...p, forward, meta } : p))
				: [...pending, { key: nextKey++, forward, meta }];
			closeForm(true);
			return;
		}

		busy = true;
		try {
			const saved = await ws.saveForward(alias, forward, meta);
			closeForm(true);
			// A new tunnel on a live connection is wanted now, not after the next reconnect.
			if (!editing && connected) void run(saved.id, true);
		} catch (err) {
			formError = errMsg(err);
		} finally {
			busy = false;
		}
	}

	/** Starts or stops a saved tunnel. Starting connects the host first when it is not connected. */
	async function run(id: number, start: boolean) {
		if (alias === null || working.has(id)) return;
		working.add(id);
		try {
			if (start) await ws.startTunnel(alias, id);
			else await ws.stopTunnel(alias, id);
		} finally {
			working.delete(id);
		}
	}

	/** Deletes the tunnel in the form. It can be put back from the toast. */
	async function remove() {
		const r = rows.find((x) => x.key === formFor);
		if (!r || busy) return;
		if (alias === null) {
			pending = pending.filter((p) => p.key !== r.key);
			closeForm(true);
			return;
		}
		const a = alias;
		const label = ws.tunnelLabel(a, r.forward);
		busy = true;
		try {
			await ws.deleteForward(a, r.forward.id);
			closeForm(true);
			toast(`Deleted tunnel ${label}`, {
				description: a,
				action: {
					label: "Undo",
					// Put back as it was: running again if it ran when it was deleted.
					onClick: () =>
						void ws
							.saveForward(a, new Forward({ ...r.forward, id: 0 }), r.meta)
							.then((saved) => (r.running ? ws.startTunnel(a, saved.id) : undefined))
							.catch((err) => toast.error(`Could not restore tunnel ${label}`, { description: errMsg(err) })),
				},
			});
		} catch (err) {
			formError = errMsg(err);
		} finally {
			busy = false;
		}
	}

	/** The form sits inside the host dialog's form: Enter saves the tunnel, not the host. */
	function onFormKeydown(e: KeyboardEvent) {
		if (e.key !== "Enter" || e.shiftKey || e.altKey) return;
		if ((e.target as HTMLElement).tagName !== "INPUT") return;
		e.preventDefault();
		e.stopPropagation();
		void save();
	}

	const inputClass = "measured h-7 px-2 text-[12.5px]";
	const hairline =
		"relative before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-foreground/[0.06] first:before:hidden";
</script>

{#snippet route(f: Forward, strong: boolean)}
	<span class={cn("measured min-w-0 truncate", strong ? "text-[13px] text-ink" : "text-xs text-muted-foreground")}>
		{bindLabel(f)}<span class="px-1 text-muted-foreground/70" aria-hidden="true">→</span><span class="sr-only"> to </span><span
			class={strong ? "text-ink-2" : undefined}>{f.targetHost}:{f.targetPort}</span>
	</span>
{/snippet}

{#snippet endpoint(
	label: string,
	where: string,
	field: "bind" | "target",
	host: { get: () => string; set: (v: string) => void },
	port: { get: () => string; set: (v: string) => void },
	portPlaceholder: string,
)}
	<div class="flex min-w-0 flex-col gap-1">
		<label for="{uid}-{field}-port" class="truncate text-xs text-ink-2" title="{label} {where}">
			{label} <span class="text-muted-foreground">{where}</span>
		</label>
		<div class="flex items-center gap-1">
			<Input
				class={cn(inputClass, "flex-1")}
				aria-label="{label}: address"
				aria-invalid={invalid === `${field}Host` || undefined}
				autocomplete="off"
				autocapitalize="off"
				spellcheck={false}
				bind:value={host.get, host.set}
			/>
			<span class="measured text-muted-foreground" aria-hidden="true">:</span>
			{#if field === "bind"}
				<Input
					id="{uid}-bind-port"
					bind:ref={portEl}
					class={cn(inputClass, "w-[4.75rem] shrink-0")}
					aria-invalid={invalid === "bindPort" || undefined}
					autocomplete="off"
					inputmode="numeric"
					placeholder={portPlaceholder}
					bind:value={port.get, port.set}
				/>
			{:else}
				<Input
					id="{uid}-target-port"
					class={cn(inputClass, "w-[4.75rem] shrink-0")}
					aria-invalid={invalid === "targetPort" || undefined}
					autocomplete="off"
					inputmode="numeric"
					placeholder={portPlaceholder}
					bind:value={port.get, port.set}
				/>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet form()}
	{@const editing = formFor !== 0}
	{@const wasRunning = editing && rows.some((r) => r.key === formFor && r.running)}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		bind:this={formEl}
		role="group"
		aria-label={editing ? "Edit tunnel" : "New tunnel"}
		class={cn("flex flex-col gap-3 bg-foreground/[0.03] px-3 py-3 first:rounded-t-xl last:rounded-b-xl", hairline)}
		onkeydown={onFormKeydown}
	>
		<div class="grid grid-cols-2 gap-x-3 gap-y-3">
			{@render endpoint(
				"Listen on",
				kind === "local" ? "this machine" : server,
				"bind",
				{ get: () => bindHost, set: (v) => (bindHost = v) },
				{ get: () => bindPort, set: (v) => (bindPort = v) },
				"5433",
			)}
			{@render endpoint(
				"Forward to",
				kind === "local" ? `(from ${server})` : "(from this machine)",
				"target",
				{ get: () => targetHost, set: (v) => (targetHost = v) },
				{ get: () => targetPort, set: (v) => (targetPort = v) },
				"5432",
			)}
		</div>

		<div class="grid grid-cols-2 items-end gap-x-3">
			<div class="flex flex-col gap-1">
				<label for="{uid}-name" class="text-xs text-ink-2">Name <span class="text-muted-foreground">optional</span></label>
				<Input
					id="{uid}-name"
					class="h-7 px-2 text-[12.5px]"
					autocomplete="off"
					spellcheck={false}
					placeholder="Postgres"
					bind:value={name}
				/>
			</div>
			<div class="flex flex-col gap-1">
				<span class="text-xs text-ink-2" aria-hidden="true">Direction</span>
				<Segmented label="Direction" options={KINDS} value={kind} onchange={(k) => (kind = k)} />
			</div>
		</div>

		<label class="flex min-w-0 items-center gap-2 text-xs text-ink-2">
			<Switch size="sm" checked={autoStart} onCheckedChange={(v) => (autoStart = v)} />
			<span class="truncate">Start whenever {alias ?? "this host"} connects</span>
		</label>

		{#if formError}<p role="alert" class="text-xs break-words text-bad">{formError}</p>{/if}

		<div class="flex items-center gap-2">
			{#if editing}
				<Button type="button" variant="ghost" size="xs" class="hover:text-bad" disabled={busy} onclick={() => void remove()}>
					<TrashIcon />Delete
				</Button>
				{#if wasRunning}<span class="text-[11px] text-muted-foreground">Saving restarts it.</span>{/if}
			{/if}
			<div class="ml-auto flex gap-1.5">
				{#if editing || rows.length > 0 || !autoOpened}
					<Button type="button" variant="ghost" size="xs" onclick={() => closeForm(true)}>Cancel</Button>
				{/if}
				<Button type="button" size="xs" disabled={busy} onclick={() => void save()}>
					{#if busy}<LoaderIcon class="animate-spin" />{/if}
					{editing ? "Save" : connected ? "Add and start" : "Add tunnel"}
				</Button>
			</div>
		</div>
	</div>
{/snippet}

{#snippet add(label: string)}
	<Button bind:ref={addEl} type="button" variant="ghost" size="xs" class="shrink-0" onclick={() => void openForm(null)}>
		<PlusIcon />{label}
	</Button>
{/snippet}

<div class="flex flex-col gap-1.5">
	{#if heading}
		<div class="flex h-6 items-center gap-2 pr-0.5 pl-2">
			<div class="flex min-w-0 flex-1 items-center gap-2">{@render heading()}</div>
			{#if formFor === null}{@render add("Add")}{/if}
		</div>
	{/if}

	{#if rows.length > 0 || formFor === 0}
		<div class="flex flex-col rounded-xl bg-foreground/[0.035]">
			{#each rows as r (r.key)}
				{@const f = r.forward}
				{#if formFor === r.key}
					{@render form()}
				{:else}
					{@const busyRow = working.has(r.key)}
					{@const label = r.meta.name || `${f.bindPort} → ${f.targetPort}`}
					<div class={cn("flex items-center gap-2.5 py-1.5 pr-1.5 pl-3", hairline)}>
						<span
							class={cn(
								"size-1.5 shrink-0 rounded-full",
								busyRow ? "animate-pulse bg-warn" : r.running ? "bg-ok" : r.error ? "bg-bad" : "bg-foreground/20",
							)}
							aria-hidden="true"
						></span>

						<div class="flex min-w-0 flex-1 flex-col py-0.5">
							<div class="flex min-w-0 items-center gap-2">
								{#if r.meta.name}
									<span class="min-w-0 truncate text-[13px] text-ink">{r.meta.name}</span>
								{:else}
									{@render route(f, true)}
								{/if}
								{#if f.kind === "remote"}
									<Badge variant="cool" title="Remote: {server} listens and forwards back to this machine.">remote</Badge>
								{/if}
								{#if r.meta.autoStart}
									<span class="shrink-0 text-[10.5px] text-muted-foreground" title="Starts whenever {server} connects">on connect</span>
								{/if}
							</div>
							{#if r.meta.name}{@render route(f, false)}{/if}
							{#if r.running && r.listen && r.listen !== `${f.bindHost}:${f.bindPort}`}
								<span class="measured truncate text-[11px] text-ok">listening on {r.listen}</span>
							{/if}
							{#if r.error && !r.running}
								<p class="line-clamp-2 text-[11.5px] break-words text-bad" title={r.error}>{r.error}</p>
							{/if}
						</div>

						{#if alias !== null}
							<span class="sr-only" role="status">{r.running ? "Running" : r.error ? "Failed" : "Stopped"}</span>
							<Button
								type="button"
								variant={r.running ? "outline" : "secondary"}
								size="xs"
								class="w-[4.25rem] shrink-0 justify-start"
								disabled={busyRow}
								aria-label="{r.running ? 'Stop' : 'Start'} tunnel {label} on {alias}"
								title={r.running || connected ? undefined : `Connects to ${alias} first`}
								onclick={() => void run(r.key, !r.running)}
							>
								{#if busyRow}
									<LoaderIcon class="animate-spin" />
								{:else if r.running}
									<SquareIcon />
								{:else if r.error}
									<RotateCwIcon />
								{:else}
									<PlayIcon />
								{/if}
								{r.running ? "Stop" : r.error ? "Retry" : "Start"}
							</Button>
						{/if}
						<Button
							type="button"
							variant="ghost"
							size="icon-xs"
							class="shrink-0 [&_svg]:size-3.5"
							aria-label="Edit tunnel {label}"
							title="Edit or delete"
							disabled={formFor !== null}
							onclick={() => void openForm(r)}
						>
							<PencilIcon />
						</Button>
					</div>
				{/if}
			{/each}
			{#if formFor === 0}{@render form()}{/if}
		</div>
	{/if}


	{#if !heading && formFor === null}
		<div class="flex">{@render add("Add tunnel")}</div>
	{/if}

	{#if alias === null && pending.length > 0}
		<p class="px-1 text-[11px] text-muted-foreground">Created when you save the host.</p>
	{/if}
</div>
