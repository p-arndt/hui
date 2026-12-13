<script lang="ts">
	import { untrack } from "svelte";
	import { ConnStatus, Forward, HostService } from "$bindings/hui/services/index";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import PlayIcon from "@lucide/svelte/icons/play";
	import SquareIcon from "@lucide/svelte/icons/square";
	import TrashIcon from "@lucide/svelte/icons/trash";
	import * as Dialog from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Badge } from "$lib/components/ui/badge";
	import * as Field from "$lib/components/ui/field";
	import Disclosure from "$lib/components/common/Disclosure.svelte";
	import Segmented from "$lib/components/common/Segmented.svelte";
	import { ws, errMsg } from "$lib/state/workspace.svelte";

	type Kind = "local" | "remote";

	const alias = $derived(ws.tunnelsFor);
	const list = $derived(alias ? (ws.tunnels[alias] ?? []) : []);
	const connected = $derived(alias !== null && ws.statuses[alias] === ConnStatus.StatusConnected);
	const runningCount = $derived(list.filter((t) => t.running).length);

	let adding = $state(false);
	let kind = $state<Kind>("local");
	let bindHost = $state("127.0.0.1");
	let bindPort = $state("");
	let targetHost = $state("localhost");
	let targetPort = $state("");
	let formError = $state("");
	let busy = $state(false);
	let pending = $state<number | null>(null);
	let confirmId = $state<number | null>(null);
	let rowError = $state("");

	const KINDS: { value: Kind; label: string }[] = [
		{ value: "local", label: "Local" },
		{ value: "remote", label: "Remote" },
	];

	const EXPLAIN: Record<Kind, string> = {
		local: "Listens on this machine and forwards to a port the server can reach.",
		remote: "The server listens and forwards connections back to a port on this machine.",
	};

	// Opening for a host loads its live tunnel state; a fresh open starts with clean UI state.
	$effect(() => {
		const a = ws.tunnelsFor;
		if (!a) return;
		untrack(() => {
			adding = false;
			confirmId = null;
			rowError = "";
			formError = "";
			void ws.loadTunnels(a);
		});
	});

	function validPort(s: string): boolean {
		const t = s.trim();
		if (!/^\d+$/.test(t)) return false;
		const n = Number(t);
		return n >= 1 && n <= 65535;
	}

	function close(open: boolean) {
		if (!open) ws.tunnelsFor = null;
	}

	async function add(e: SubmitEvent) {
		e.preventDefault();
		if (!alias) return;
		formError = "";
		const bh = bindHost.trim();
		const th = targetHost.trim();
		if (!bh) {
			formError = "Enter a bind host.";
			return;
		}
		if (!th) {
			formError = "Enter a target host.";
			return;
		}
		if (!validPort(bindPort)) {
			formError = "Bind port must be a number from 1 to 65535.";
			return;
		}
		if (!validPort(targetPort)) {
			formError = "Target port must be a number from 1 to 65535.";
			return;
		}
		busy = true;
		try {
			await HostService.AddForward(
				alias,
				new Forward({
					id: 0,
					kind,
					bindHost: bh,
					bindPort: Number(bindPort),
					targetHost: th,
					targetPort: Number(targetPort),
				}),
			);
			bindPort = "";
			targetPort = "";
			adding = false;
			await ws.loadTunnels(alias);
		} catch (err) {
			formError = errMsg(err);
		} finally {
			busy = false;
		}
	}

	async function toggle(id: number, running: boolean) {
		if (!alias || pending !== null) return;
		pending = id;
		rowError = "";
		try {
			if (running) await ws.stopTunnel(alias, id);
			else await ws.startTunnel(alias, id);
		} finally {
			pending = null;
		}
	}

	/** First click asks, second click deletes. */
	async function remove(id: number) {
		if (!alias) return;
		if (confirmId !== id) {
			confirmId = id;
			return;
		}
		confirmId = null;
		rowError = "";
		try {
			// A running tunnel would keep listening after its forward is gone, with no way to stop it.
			if ((ws.tunnels[alias] ?? []).some((t) => t.forward.id === id && t.running)) {
				await ws.stopTunnel(alias, id);
			}
			await HostService.DeleteForward(alias, id);
			await ws.loadTunnels(alias);
		} catch (err) {
			rowError = errMsg(err);
		}
	}
</script>

{#snippet input(
	id: string,
	label: string,
	where: string,
	get: () => string,
	set: (v: string) => void,
	opts: { numeric?: boolean; placeholder?: string } = {},
)}
	<Field.Field class="gap-1.5">
		<Field.Label for={id} class="text-xs font-normal text-muted-foreground">
			{label}{#if where}<span class="text-[11px]">({where})</span>{/if}
		</Field.Label>
		<Input
			{id}
			class="measured"
			autocomplete="off"
			spellcheck={false}
			inputmode={opts.numeric ? "numeric" : undefined}
			placeholder={opts.placeholder}
			bind:value={get, set}
		/>
	</Field.Field>
{/snippet}

<Dialog.Root open={alias !== null} onOpenChange={close}>
	<Dialog.Content class="sm:max-w-[620px]">
		{#if alias}
			<Dialog.Header>
				<Dialog.Title class="flex items-center gap-2.5">
					<span>Tunnels · <span class="measured">{alias}</span></span>
					<Badge variant={runningCount > 0 ? "ok" : "default"}>
						{runningCount > 0 ? `${runningCount} running` : "None running"}
					</Badge>
				</Dialog.Title>
				<Dialog.Description>Forward ports between this machine and {alias}.</Dialog.Description>
			</Dialog.Header>

			<div class="flex max-h-[50vh] flex-col gap-2 overflow-y-auto pr-1">
				{#if list.length === 0}
					<div class="rounded-xl bg-foreground/[0.035] px-4 py-8 text-center text-muted-foreground">
						<p class="text-[13px] text-ink-2">No tunnels on {alias}</p>
						<p class="mt-1 text-xs text-muted-foreground">
							Forward a remote port to your machine, e.g. Postgres on 5432.
						</p>
					</div>
				{/if}

				<div class="flex flex-col rounded-xl bg-foreground/[0.035]">
					{#each list as t (t.forward.id)}
					{@const f = t.forward}
					<div class="relative flex items-start gap-3 px-3 py-2.5 before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-foreground/[0.06] first:before:hidden">
						<Badge variant={f.kind === "local" ? "signal" : "cool"} class="mt-0.5" title={EXPLAIN[f.kind as Kind] ?? ""}>
							<span class="font-semibold">{f.kind === "local" ? "L" : "R"}</span>
							{f.kind}
						</Badge>

						<div class="min-w-0 flex-1">
							<div class="measured truncate text-[13px] text-ink">
								{f.bindHost}:{f.bindPort} → {f.targetHost}:{f.targetPort}
							</div>
							{#if t.running}
								<div class="mt-0.5 flex items-center gap-1.5 text-xs text-ok">
									<span class="size-1.5 rounded-full bg-ok" aria-hidden="true"></span>
									Running
									{#if t.listen}<span class="measured text-muted-foreground">{t.listen}</span>{/if}
								</div>
							{:else}
								<div class="mt-0.5 text-xs text-muted-foreground">Stopped</div>
							{/if}
							{#if t.error}<p class="mt-1 text-xs text-bad">{t.error}</p>{/if}
						</div>

						<div class="flex shrink-0 items-center gap-1">
							<Button
								variant="outline"
								size="sm"
								disabled={pending !== null}
								aria-label={t.running ? `Stop tunnel ${f.bindPort}` : `Start tunnel ${f.bindPort}`}
								onclick={() => toggle(f.id, t.running)}
							>
								{#if t.running}<SquareIcon />Stop{:else}<PlayIcon />Start{/if}
							</Button>
							{#if confirmId === f.id}
								<Button variant="destructive" size="sm" onclick={() => remove(f.id)}>Delete?</Button>
							{:else}
								<Button
									variant="ghost"
									size="icon-sm"
									class="text-muted-foreground"
									aria-label="Delete tunnel"
									title="Delete tunnel"
									onclick={() => remove(f.id)}
								>
									<TrashIcon />
								</Button>
							{/if}
						</div>
					</div>
				{/each}
				</div>
				{#if rowError}<p role="alert" class="text-xs text-bad">{rowError}</p>{/if}
			</div>

			<div class="relative flex flex-col gap-3 pt-4 before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-foreground/[0.06]">
				<Disclosure bind:open={adding} triggerClass="self-start text-[13px] font-normal tracking-normal normal-case text-ink-2">
					{#snippet label()}<PlusIcon class="size-4" />Add tunnel{/snippet}
					<form onsubmit={add} class="flex flex-col gap-4 pt-3">
						<div class="flex flex-col gap-2">
							<Segmented label="Tunnel kind" options={KINDS} value={kind} onchange={(k) => (kind = k)} />
							<p class="text-xs text-muted-foreground">{EXPLAIN[kind]}</p>
						</div>

						<div class="grid grid-cols-2 gap-3">
							{@render input("tunnel-bind-host", "Bind host", kind === "local" ? "this machine" : "the server", () => bindHost, (v) => (bindHost = v))}
							{@render input("tunnel-bind-port", "Bind port", "", () => bindPort, (v) => (bindPort = v), { numeric: true, placeholder: "e.g. 5433" })}
							{@render input("tunnel-target-host", "Target host", kind === "local" ? "the server" : "this machine", () => targetHost, (v) => (targetHost = v))}
							{@render input("tunnel-target-port", "Target port", "", () => targetPort, (v) => (targetPort = v), { numeric: true, placeholder: "e.g. 5432" })}
						</div>

						{#if formError}<p role="alert" class="text-xs text-bad">{formError}</p>{/if}

						<div class="flex items-center justify-between gap-3">
							<p class="text-xs text-muted-foreground">
								{#if !connected}Starting a tunnel connects to {alias}.{/if}
							</p>
							<div class="flex gap-2">
								<Button type="button" variant="outline" onclick={() => (adding = false)}>Cancel</Button>
								<Button type="submit" disabled={busy}>Add</Button>
							</div>
						</div>
					</form>
				</Disclosure>
				{#if !adding && !connected}
					<p class="text-xs text-muted-foreground">Starting a tunnel connects to {alias}.</p>
				{/if}
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
