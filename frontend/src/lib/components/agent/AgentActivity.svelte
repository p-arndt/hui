<script lang="ts">
	// SPIKE: what agents did, newest first: the recorded activity plus live events.
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import * as Dialog from "$lib/components/ui/dialog";
	import * as Select from "$lib/components/ui/select";
	import { Button } from "$lib/components/ui/button";
	import { agent } from "$lib/state/agent.svelte";
	import Revealed from "./Revealed.svelte";

	const ALL = "*";
	let host = $state(ALL);
	let client = $state(ALL);

	$effect(() => {
		if (agent.activityOpen) void agent.loadActivity();
	});

	const hosts = $derived([...new Set(agent.activity.map((a) => a.alias).filter(Boolean))].sort());
	const clients = $derived([...new Set(agent.activity.map((a) => a.clientName).filter(Boolean))].sort());
	const rows = $derived(
		agent.activity.filter((a) => (host === ALL || a.alias === host) && (client === ALL || a.clientName === client)),
	);

	const DECISION_CLASS: Record<string, string> = {
		auto: "text-muted-foreground",
		allowed: "text-ok",
		declined: "text-bad",
		timeout: "text-warn",
		removed: "text-warn",
		aborted: "text-warn",
		error: "text-bad",
	};

	const time = (ms: number) =>
		new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
	const day = (ms: number) => new Date(ms).toLocaleString();
	const duration = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`);
</script>

<Dialog.Root bind:open={agent.activityOpen}>
	<Dialog.Content class="flex h-[min(640px,calc(100vh-4rem))] flex-col gap-4 sm:max-w-[min(1040px,calc(100vw-4rem))]">
		<Dialog.Header>
			<Dialog.Title>Agent activity</Dialog.Title>
			<Dialog.Description>Every tool call agents made, newest first. Output is never recorded.</Dialog.Description>
		</Dialog.Header>

		<div class="flex flex-wrap items-center gap-2">
			<Select.Root type="single" bind:value={host}>
				<Select.Trigger size="sm" class="w-44" aria-label="Filter by host">{host === ALL ? "All hosts" : host}</Select.Trigger>
				<Select.Content>
					<Select.Item value={ALL} label="All hosts">All hosts</Select.Item>
					{#each hosts as h (h)}
						<Select.Item value={h} label={h}>{h}</Select.Item>
					{/each}
				</Select.Content>
			</Select.Root>
			<Select.Root type="single" bind:value={client}>
				<Select.Trigger size="sm" class="w-44" aria-label="Filter by client">{client === ALL ? "All clients" : client}</Select.Trigger>
				<Select.Content>
					<Select.Item value={ALL} label="All clients">All clients</Select.Item>
					{#each clients as c (c)}
						<Select.Item value={c} label={c}>{c}</Select.Item>
					{/each}
				</Select.Content>
			</Select.Root>
			<span class="measured text-xs text-muted-foreground">{rows.length} of {agent.activity.length}</span>
			<Button variant="secondary" size="sm" class="ml-auto" onclick={() => void agent.openLog()}>
				<FileTextIcon />Open log file
			</Button>
		</div>

		<div class="min-h-0 flex-1 overflow-auto rounded-xl bg-foreground/[0.035] ring-1 ring-foreground/[0.04]">
			{#if rows.length}
				<table class="w-full border-collapse text-left text-[12px]">
					<thead class="sticky top-0 bg-[var(--solid-paper-2)] text-[11px] text-muted-foreground">
						<tr>
							<th class="px-3 py-2 font-medium">Time</th>
							<th class="px-3 py-2 font-medium">Client</th>
							<th class="px-3 py-2 font-medium">Host</th>
							<th class="px-3 py-2 font-medium">Tool</th>
							<th class="px-3 py-2 font-medium">Detail</th>
							<th class="px-3 py-2 font-medium">Decision</th>
							<th class="px-3 py-2 text-right font-medium">Exit</th>
							<th class="px-3 py-2 text-right font-medium">Duration</th>
						</tr>
					</thead>
					<tbody>
						{#each rows as a, i (i)}
							<tr class="border-t border-foreground/[0.06] align-top">
								<td class="measured px-3 py-1.5 whitespace-nowrap text-muted-foreground" title={day(a.time)}>{time(a.time)}</td>
								<td class="max-w-36 px-3 py-1.5 break-words"><Revealed text={a.clientName} /></td>
								<td class="measured px-3 py-1.5 whitespace-nowrap">{a.alias}</td>
								<td class="measured px-3 py-1.5 whitespace-nowrap text-ink-2"><Revealed text={a.tool} /></td>
								<td class="measured max-w-80 px-3 py-1.5 break-all whitespace-pre-wrap">
									<Revealed text={a.detail} />
									{#if a.error}<div class="text-bad"><Revealed text={a.error} /></div>{/if}
									{#if a.summary && !a.error}<div class="text-bad"><Revealed text={a.summary} /></div>{/if}
								</td>
								<td class="px-3 py-1.5 whitespace-nowrap font-medium {DECISION_CLASS[a.decision] ?? 'text-muted-foreground'}">
									{a.decision}{#if a.exitCode > 0}<span class="text-bad"> · failed</span>{/if}
								</td>
								<td class="measured px-3 py-1.5 text-right {a.exitCode > 0 ? 'text-bad' : 'text-muted-foreground'}">{a.exitCode >= 0 ? a.exitCode : "–"}</td>
								<td class="measured px-3 py-1.5 text-right whitespace-nowrap text-muted-foreground">{duration(a.durationMs)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<div class="grid h-full place-items-center px-6 py-16 text-center text-[13px] text-muted-foreground">
					{agent.activity.length ? "Nothing matches these filters." : "No agent has done anything yet."}
				</div>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
