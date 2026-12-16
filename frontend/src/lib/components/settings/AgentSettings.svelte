<script lang="ts">
	// SPIKE: Settings > Agent. The MCP interface switch, how a client connects, the approval
	// timeout, the kill switch, connected clients and the access level of every folder and host.
	import CopyIcon from "@lucide/svelte/icons/copy";
	import OctagonXIcon from "@lucide/svelte/icons/octagon-x";
	import FolderIcon from "@lucide/svelte/icons/folder";
	import type { Snippet } from "svelte";
	import { toast } from "svelte-sonner";
	import * as Select from "$lib/components/ui/select";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Switch } from "$lib/components/ui/switch";
	import { AGENT_LEVELS, TIMEOUT_MAX, TIMEOUT_MIN, agent, levelLabel } from "$lib/state/agent.svelte";
	import { ws } from "$lib/state/workspace.svelte";

	/** Select value for "no own level": the host inherits its folder's. */
	const INHERIT = "inherit";

	let { row, group }: { row: Snippet<[string, string | undefined, Snippet, string?]>; group: Snippet<[string, Snippet]> } = $props();

	const s = $derived(agent.settings);
	const claudeLine = $derived(s?.configLine ? `claude mcp add hui -- ${s.configLine}` : "");

	/** Folders in the sidebar's order, plus any only named by a host; "" holds hosts without one. */
	const folders = $derived.by(() => {
		const names = [...ws.folders];
		for (const h of ws.hosts) {
			const g = (h.group ?? "").trim();
			if (g && !names.includes(g)) names.push(g);
		}
		return names;
	});
	const hostsIn = (folder: string) =>
		ws.hosts.filter((h) => (h.group ?? "").trim() === folder).sort((a, b) => a.alias.localeCompare(b.alias));
	const loose = $derived(hostsIn(""));

	const folderLevel = (f: string) => (f ? (s?.folderLevels?.[f] ?? "off") : "off");

	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success("Copied");
		} catch {
			toast.error("Could not copy");
		}
	}

	function setTimeoutFrom(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const n = Number(input.value);
		if (Number.isFinite(n)) void agent.setApprovalTimeout(n);
		input.value = String(s?.approvalTimeoutSec ?? "");
	}
</script>

{#snippet levelSelect(id: string, value: string, label: string, onchange: (v: string) => void, inherit?: string)}
	<Select.Root type="single" {value} onValueChange={onchange}>
		<Select.Trigger {id} size="sm" class="w-44" aria-label={label}>
			{value === INHERIT ? `Inherit (${levelLabel(inherit)})` : levelLabel(value)}
		</Select.Trigger>
		<Select.Content>
			{#if inherit !== undefined}
				<Select.Item value={INHERIT} label="Inherit ({levelLabel(inherit)})">Inherit ({levelLabel(inherit)})</Select.Item>
			{/if}
			{#each AGENT_LEVELS as l (l.value)}
				<Select.Item value={l.value} label={l.label}>{l.label}</Select.Item>
			{/each}
		</Select.Content>
	</Select.Root>
{/snippet}

{#snippet hostRow(alias: string, inherit: string)}
	{@const own = s?.hostLevels?.[alias]}
	{@const eff = agent.effective[alias]}
	<div class="relative flex min-h-11 items-center gap-6 py-1.5 pr-4 pl-10 before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-foreground/[0.06]">
		<label for="agent-host-{alias}" class="measured min-w-0 flex-1 truncate text-[13px] text-foreground">{alias}</label>
		{#if eff && eff !== (own || inherit)}
			<span class="text-[11.5px] text-muted-foreground" title="The level that applies right now">now {levelLabel(eff)}</span>
		{/if}
		{@render levelSelect(`agent-host-${alias}`, own || INHERIT, `Level for ${alias}`, (v) => void agent.setHostLevel(alias, v === INHERIT ? "" : v), inherit)}
	</div>
{/snippet}

<div class="flex max-w-2xl flex-col gap-7">
	{#if !s}
		<p class="rounded-xl bg-foreground/[0.035] px-4 py-6 text-center text-[13px] text-muted-foreground ring-1 ring-foreground/[0.04]">
			The agent interface is not available in this build.
		</p>
	{:else}
		{#snippet enabledCtl()}
			<Switch id="agent-enabled" checked={s.enabled} onCheckedChange={(on) => void agent.setEnabled(on)} />
		{/snippet}
		{#snippet timeoutCtl()}
			<Input
				id="agent-timeout"
				type="number"
				min={TIMEOUT_MIN}
				max={TIMEOUT_MAX}
				step="30"
				class="measured w-24 text-right"
				value={s.approvalTimeoutSec}
				onchange={setTimeoutFrom}
			/>
			<span class="text-xs text-muted-foreground">s</span>
		{/snippet}
		{#snippet killCtl()}
			<Button variant="destructive" size="sm" onclick={() => void agent.kill()}>
				<OctagonXIcon />Kill switch
			</Button>
		{/snippet}
		{#snippet generalRows()}
			{@render row("Agent interface", "Lets MCP clients such as Claude Code use your hosts through hui, within the levels below.", enabledCtl, "agent-enabled")}
			{@render row("Approval timeout", `A request nobody answers is declined after this, ${TIMEOUT_MIN} to ${TIMEOUT_MAX} seconds.`, timeoutCtl, "agent-timeout")}
			{@render row("Kill switch", "Disconnects every client, aborts what runs, declines every request and turns the interface off.", killCtl)}
		{/snippet}
		{@render group("Agent interface", generalRows)}

		<section class="flex flex-col gap-2">
			<h3 class="section-label px-1">Connect a client</h3>
			<div class="flex flex-col gap-3 rounded-xl bg-foreground/[0.035] p-4 ring-1 ring-foreground/[0.04]">
				<p class="text-[12px] leading-snug text-muted-foreground">
					The MCP client runs this command. hui must be running; a new client asks you first.
				</p>
				{#each [{ label: "Command", text: s.configLine }, { label: "Claude Code", text: claudeLine }] as line (line.label)}
					{#if line.text}
						<div class="flex flex-col gap-1">
							<span class="text-[11.5px] text-muted-foreground">{line.label}</span>
							<div class="flex items-center gap-2">
								<code class="measured min-w-0 flex-1 rounded-md bg-foreground/[0.05] px-2.5 py-1.5 font-mono text-[12px] break-all text-foreground select-text">{line.text}</code>
								<Button variant="ghost" size="icon-sm" aria-label="Copy {line.label}" title="Copy" onclick={() => void copy(line.text)}>
									<CopyIcon class="size-3.5" />
								</Button>
							</div>
						</div>
					{/if}
				{/each}
			</div>
		</section>

		<section class="flex flex-col gap-2">
			<h3 class="section-label px-1">Connected clients</h3>
			<div class="rounded-xl bg-foreground/[0.035] ring-1 ring-foreground/[0.04]">
				{#each agent.state?.clients ?? [] as c (c.id)}
					<div class="relative flex min-h-12 items-center gap-4 px-4 py-2 before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-foreground/[0.06] first:before:hidden">
						<div class="min-w-0 flex-1">
							<div class="truncate text-[13px] font-medium text-foreground">{c.name}</div>
							<div class="text-[11.5px] text-muted-foreground">since {new Date(c.connectedAt).toLocaleString()}</div>
						</div>
						<Button variant="secondary" size="sm" onclick={() => void agent.disconnect(c.id)}>Disconnect</Button>
					</div>
				{:else}
					<p class="px-4 py-3 text-[12px] text-muted-foreground">No client is connected.</p>
				{/each}
			</div>
		</section>

		<section class="flex flex-col gap-2">
			<h3 class="section-label px-1">Access levels</h3>
			<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-1 text-[12px] leading-snug">
				{#each AGENT_LEVELS as l (l.value)}
					<dt class="font-medium text-foreground">{l.label}</dt>
					<dd class="text-muted-foreground">{l.hint}</dd>
				{/each}
			</dl>
			<p class="px-1 text-[12px] leading-snug text-muted-foreground">
				A host without its own level takes its folder's; a folder without one is off. Sensitive files always need approval.
			</p>
			<div class="rounded-xl bg-foreground/[0.035] ring-1 ring-foreground/[0.04]">
				{#each folders as f (f)}
					<div class="relative flex min-h-12 items-center gap-6 px-4 py-2 before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-foreground/[0.06] first:before:hidden">
						<label for="agent-folder-{f}" class="flex min-w-0 flex-1 items-center gap-2 text-[13px] font-medium text-foreground">
							<FolderIcon class="size-3.5 shrink-0 text-muted-foreground" /><span class="truncate">{f}</span>
						</label>
						{@render levelSelect(`agent-folder-${f}`, folderLevel(f), `Level for folder ${f}`, (v) => void agent.setFolderLevel(f, v))}
					</div>
					{#each hostsIn(f) as h (h.alias)}
						{@render hostRow(h.alias, folderLevel(f))}
					{/each}
				{/each}
				{#if loose.length}
					<div class="relative flex min-h-10 items-center px-4 py-2 text-[12px] text-muted-foreground before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-foreground/[0.06] first:before:hidden">
						Not in a folder
					</div>
					{#each loose as h (h.alias)}
						{@render hostRow(h.alias, "off")}
					{/each}
				{/if}
				{#if !folders.length && !loose.length}
					<p class="px-4 py-3 text-[12px] text-muted-foreground">No hosts yet.</p>
				{/if}
			</div>
		</section>
	{/if}
</div>
