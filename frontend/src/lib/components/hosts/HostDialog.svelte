<script lang="ts">
	import type { Host } from "$bindings/hui/services/models";
	import { toast } from "svelte-sonner";
	import { tick, untrack } from "svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { tunnels } from "$lib/state/tunnels.svelte";
	import { errMsg } from "$lib/utils";
	import { hasControlChars } from "$lib/remote";
	import * as Dialog from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import * as FieldUI from "$lib/components/ui/field";
	import Disclosure from "$lib/components/common/Disclosure.svelte";
	import Segmented from "$lib/components/common/Segmented.svelte";
	import { settings, type OpenWith } from "$lib/state/settings.svelte";
	import { cn } from "$lib/utils.js";
	import LoaderIcon from "@lucide/svelte/icons/loader-circle";
	import HostTunnels, { escapeTunnelForm, type PendingTunnel } from "$lib/components/tunnels/HostTunnels.svelte";
	import { folderJumpFor } from "./jump";

	type Field =
		| "alias"
		| "hostName"
		| "user"
		| "port"
		| "identityFile"
		| "defaultDir"
		| "startupCommand"
		| "group"
		| "description"
		| "tags"
		| "proxyJump"
		| "proxyCommand";

	const EMPTY: Record<Field, string> = {
		alias: "",
		hostName: "",
		user: "",
		port: "22",
		identityFile: "",
		defaultDir: "",
		startupCommand: "",
		group: "",
		description: "",
		tags: "",
		proxyJump: "",
		proxyCommand: "",
	};

	function fromHost(h: Host | null): Record<Field, string> {
		if (!h) return { ...EMPTY };
		return {
			alias: h.alias ?? "",
			hostName: h.hostName ?? "",
			user: h.user ?? "",
			port: String(h.port || 22),
			identityFile: h.identityFile ?? "",
			defaultDir: h.defaultDir ?? "",
			startupCommand: h.startupCommand ?? "",
			group: h.group ?? "",
			description: h.description ?? "",
			tags: (h.tags ?? []).join(", "),
			proxyJump: h.proxyJump ?? "",
			proxyCommand: h.proxyCommand ?? "",
		};
	}

	let f = $state<Record<Field, string>>({ ...EMPTY });
	let submitted = $state(false);
	let submitError = $state("");
	let busy = $state(false);
	let advancedOpen = $state(false);
	let tunnelsOpen = $state(false);
	/** Tunnels added while creating a host; saved once the host exists. */
	let pendingTunnels = $state<PendingTunnel[]>([]);
	const tunnelCount = $derived(ws.editing ? (tunnels.byHost[ws.editing.alias] ?? []).length : pendingTunnels.length);
	/** This host's own "open with", kept in hui's settings rather than with the host. */
	let openWith = $state<OpenWith | "default">("default");
	const OPEN_WITH_OPTIONS = $derived<{ value: OpenWith | "default"; label: string }[]>([
		{ value: "default", label: `Default (${settings.openWith === "files" ? "Files" : "Terminal"})` },
		{ value: "shell", label: "Terminal" },
		{ value: "files", label: "Files" },
	]);

	/** The jump host the folder in the form lends this host; it follows the Folder field. */
	const folderJump = $derived(folderJumpFor(ws.folderJumps, f.group, f.alias, f.hostName));
	const proxyJumpHint = $derived.by(() => {
		if (!folderJump || f.proxyJump.trim()) return undefined;
		const from = `from folder ${f.group.trim()}`;
		if (f.proxyCommand.trim()) return `Not using ${folderJump} ${from}: the ProxyCommand below wins.`;
		return `Empty = ${folderJump}, ${from}. "none" connects directly.`;
	});

	const editingAlias = $derived(ws.editing?.alias ?? "");
	const isEdit = $derived(ws.editing !== null);

	// Reset the form every time the dialog opens, and whenever the host to edit changes.
	$effect(() => {
		if (!ws.hostDialogOpen) return;
		const h = ws.editing;
		untrack(() => {
			f = fromHost(h);
			submitted = false;
			submitError = "";
			busy = false;
			openWith = (h && settings.hostOpenWith[h.alias]) || "default";
			advancedOpen = Boolean(h && (openWith !== "default" || h.defaultDir || h.startupCommand || h.group || h.tags?.length || h.proxyJump || h.proxyCommand));
			pendingTunnels = [];
			// Folded away only while there is nothing in it.
			tunnelsOpen = Boolean(h && (tunnels.byHost[h.alias] ?? []).length);
			if (h) void tunnels.load(h.alias);
		});
	});

	const errors = $derived.by<Partial<Record<Field, string>>>(() => {
		const e: Partial<Record<Field, string>> = {};
		const alias = f.alias.trim();
		if (!alias) e.alias = "Alias is required";
		else if (/\s/.test(alias)) e.alias = "Alias must not contain spaces";
		if (!f.hostName.trim()) e.hostName = "Host name is required";
		const p = f.port.trim() === "" ? 22 : Number(f.port);
		if (!Number.isInteger(p) || p < 1 || p > 65535) e.port = "Port must be 1-65535";
		if (hasControlChars(f.startupCommand)) e.startupCommand = "Must not contain control characters (tabs, newlines)";
		return e;
	});

	/** Errors show only after the first submit, then update live as the user types. */
	const shown = (k: Field) => (submitted ? errors[k] : undefined);
	const invalid = (k: Field) => (shown(k) ? true : undefined);
	const hasErrors = $derived(Object.keys(errors).length > 0);

	async function submit(ev?: Event) {
		ev?.preventDefault();
		if (busy) return;
		submitted = true;
		submitError = "";
		if (hasErrors) {
			// The fields scroll, so an error may be out of view: focus (and so reveal) the first one.
			const first = Object.keys(errors)[0];
			if (first === "startupCommand") advancedOpen = true;
			await tick();
			document.getElementById(`h-${first}`)?.focus();
			return;
		}

		const alias = f.alias.trim();
		const h: Host = {
			alias,
			hostName: f.hostName.trim(),
			user: f.user.trim(),
			port: f.port.trim() === "" ? 22 : Number(f.port),
			identityFile: f.identityFile.trim(),
			group: f.group.trim(),
			description: f.description.trim(),
			tags: f.tags
				.split(",")
				.map((t) => t.trim())
				.filter((t) => t.length > 0),
			defaultDir: f.defaultDir.trim(),
			startupCommand: f.startupCommand.trim(),
			proxyJump: f.proxyJump.trim(),
			folderProxyJump: "", // the store fills it; never saved from here
			proxyCommand: f.proxyCommand.trim(),
			pinned: ws.editing?.pinned ?? false,
			visits: ws.editing?.visits ?? 0,
			lastConnect: ws.editing?.lastConnect ?? 0,
			pinOrder: ws.editing?.pinOrder ?? 0,
			order: ws.editing?.order ?? 0,
		};

		busy = true;
		try {
			await ws.saveHost(h, editingAlias);
			settings.setHostOpenWith(alias, openWith === "default" ? undefined : openWith);
			ws.hostDialogOpen = false;
			toast.success(`Saved ${alias}`);
			if (!isEdit && pendingTunnels.length) void createPendingTunnels(alias, pendingTunnels);
		} catch (err) {
			submitError = errMsg(err);
		} finally {
			busy = false;
		}
	}

	/** Creates the tunnels added to a new host; a failure is reported but keeps the saved host. */
	async function createPendingTunnels(alias: string, list: PendingTunnel[]) {
		for (const t of list) {
			try {
				await tunnels.saveForward(alias, t.forward, t.meta);
			} catch (err) {
				const f = t.forward;
				toast.error(`Could not add tunnel ${t.meta.name || `${f.bindPort} → ${f.targetPort}`} to ${alias}`, {
					description: errMsg(err),
				});
			}
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			void submit();
		}
	}
</script>

{#snippet field(
	key: Field,
	label: string,
	opts: { placeholder?: string; hint?: string; mono?: boolean; wide?: boolean; autofocus?: boolean; numeric?: boolean; required?: boolean; list?: string } = {},
)}
	<FieldUI.Field class={cn("gap-1.5", opts.wide && "col-span-2")} data-invalid={invalid(key)}>
		<FieldUI.Label for="h-{key}" class="text-xs font-normal text-muted-foreground">{label}{#if opts.required}<span class="ml-1 text-[11px] text-muted-foreground/70">required</span>{/if}</FieldUI.Label>
		<Input
			id="h-{key}"
			class={cn(opts.mono !== false && "measured")}
			bind:value={f[key]}
			aria-invalid={invalid(key)}
			placeholder={opts.placeholder}
			autocapitalize="off"
			spellcheck={false}
			autofocus={opts.autofocus}
			inputmode={opts.numeric ? "numeric" : undefined}
			list={opts.list}
		/>
		{#if shown(key)}
			<FieldUI.Error class="text-[11px]">{shown(key)}</FieldUI.Error>
		{:else if opts.hint}
			<FieldUI.Description class="text-[11px]">{opts.hint}</FieldUI.Description>
		{/if}
	</FieldUI.Field>
{/snippet}

{#snippet heading(text: string)}
	<h3 class="section-label">{text}</h3>
{/snippet}

<Dialog.Root bind:open={ws.hostDialogOpen}>
	<!-- Capped to the window: the fields scroll, the header and the buttons stay put. -->
	<Dialog.Content
		class="max-h-[calc(100vh-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-4 p-5 sm:max-w-[560px]"
		onEscapeKeydown={escapeTunnelForm}
	>
		<Dialog.Header>
			<Dialog.Title>{isEdit ? `Edit ${editingAlias}` : "New host"}</Dialog.Title>
		</Dialog.Header>

		<!-- Ctrl+Enter saves from any field. -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form class="flex min-h-0 flex-col gap-4" onsubmit={submit} {onkeydown} novalidate>
			<!-- Bleeds into the padding so focus rings are not clipped by the scroll box. -->
			<div class="-mx-5 -my-1 grid min-h-0 gap-5 overflow-y-auto px-5 py-1">
				<section class="grid gap-3">
					{@render heading("Connection")}
					<div class="grid grid-cols-2 gap-3">
						{@render field("alias", "Alias", { placeholder: "prod-db", autofocus: true, required: true })}
						{@render field("hostName", "Host name", { placeholder: "db.example.com", required: true })}
						{@render field("user", "User", { placeholder: "deploy" })}
						{@render field("port", "Port", { numeric: true })}
						{@render field("description", "Description", { placeholder: "e.g. NAS in the basement", mono: false, wide: true })}
					</div>
				</section>

				<section class="grid gap-3">
					{@render heading("Authentication")}
					{@render field("identityFile", "Identity file", {
						placeholder: "~/.ssh/id_ed25519",
						hint: "Empty = SSH agent and default keys.",
					})}
				</section>

				<Disclosure bind:open={advancedOpen}>
					{#snippet label()}Advanced{/snippet}
					<div class="grid grid-cols-2 gap-3 pt-3">
						<FieldUI.Field class="col-span-2 gap-1.5">
							<FieldUI.Label class="text-xs font-normal text-muted-foreground">Open with</FieldUI.Label>
							<Segmented label="Open with" options={OPEN_WITH_OPTIONS} value={openWith} onchange={(v) => (openWith = v)} />
							<FieldUI.Description class="text-[11px]">What Enter or a double-click on this host opens; Ctrl+Enter opens the other.</FieldUI.Description>
						</FieldUI.Field>
						{@render field("defaultDir", "Default directory", { placeholder: "/srv/app", wide: true })}
						{@render field("startupCommand", "Startup command", {
							placeholder: "tmux new -A -s main",
							hint: "Typed into every new shell on this host, after the cd.",
							wide: true,
						})}
						{@render field("group", "Folder", { placeholder: "Production", mono: false, list: "host-folders" })}
						<!-- Suggests the existing folders; a new name makes a new folder. -->
						<datalist id="host-folders">
							{#each ws.folders as name (name)}<option value={name}></option>{/each}
						</datalist>
						{@render field("tags", "Tags", { placeholder: "web, eu-west", mono: false })}
						{@render field("proxyJump", "ProxyJump", {
							placeholder: folderJump ? `${folderJump} (from folder)` : "bastion",
							hint: proxyJumpHint,
							wide: true,
						})}
						{@render field("proxyCommand", "ProxyCommand", {
							placeholder: "nc %h %p",
							hint: "Runs without a shell; %h %p %r %n expand.",
							wide: true,
						})}
					</div>
				</Disclosure>

				<Disclosure bind:open={tunnelsOpen}>
					{#snippet label()}Tunnels{#if tunnelCount > 0}<span class="ml-0.5 tabular-nums text-muted-foreground/70">{tunnelCount}</span>{/if}{/snippet}
					<div class="flex flex-col gap-2 pt-3">
						{#if tunnelCount === 0}
							<p class="text-xs text-muted-foreground">
								Forward a port between this machine and the server, e.g. its Postgres on 5432 to localhost:5433.
							</p>
						{/if}
						<HostTunnels alias={isEdit ? editingAlias : null} bind:pending={pendingTunnels} />
					</div>
				</Disclosure>
			</div>

			{#if submitError}
				<p role="alert" class="rounded-lg bg-bad/[0.08] px-2.5 py-2 text-xs break-words text-bad">
					{submitError}
				</p>
			{/if}

			<div class="flex justify-end gap-2">
				<Dialog.Close>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="sm" type="button">Cancel</Button>
					{/snippet}
				</Dialog.Close>
				<Button type="submit" size="sm" disabled={busy}>
					{#if busy}<LoaderIcon class="animate-spin" />Saving…{:else}Save{/if}
				</Button>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
