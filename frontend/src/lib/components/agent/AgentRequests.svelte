<script lang="ts">
	// SPIKE: approval cards for agent requests, bottom right. Non-blocking: they never take focus
	// and add no global keys, so typing in a terminal or editor can never answer one. Ctrl+Enter
	// and Esc only act while focus is inside that card. No dialog role either: keys.svelte.ts
	// treats an open dialog as "leader off", and a card must not change the keyboard.
	import { fly } from "svelte/transition";
	import BotIcon from "@lucide/svelte/icons/bot";
	import MessageSquareIcon from "@lucide/svelte/icons/message-square";
	import type { AgentRequest } from "$bindings/hui/services/index";
	import { Button } from "$lib/components/ui/button";
	import { Kbd } from "$lib/components/ui/kbd";
	import { agent, requestTitle } from "$lib/state/agent.svelte";
	import Revealed from "./Revealed.svelte";
	import { focusContent } from "$lib/keys.svelte";

	const MAX_CARDS = 3;

	const shown = $derived(agent.requests.slice(0, MAX_CARDS));
	const more = $derived(agent.requests.length - shown.length);

	let now = $state(Date.now());
	$effect(() => {
		if (!agent.requests.length) return;
		now = Date.now();
		const t = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(t);
	});

	let notes = $state<Record<string, string>>({});
	let noteOpen = $state<Record<string, boolean>>({});
	let busy = $state<Record<string, boolean>>({});

	function left(r: AgentRequest): string {
		const s = Math.max(0, Math.ceil((r.expiresAt - now) / 1000));
		const m = Math.floor(s / 60);
		return m ? `${m}:${String(s % 60).padStart(2, "0")}` : `${s}s`;
	}

	async function answer(r: AgentRequest, allow: boolean) {
		if (busy[r.id]) return;
		busy[r.id] = true;
		const ok = await agent.answer(r.id, allow, allow ? "" : (notes[r.id] ?? ""));
		busy[r.id] = false;
		if (ok) {
			delete notes[r.id];
			delete noteOpen[r.id];
		}
	}

	// A card that has focus goes away (answered, timed out, client gone): give the keyboard back
	// to the tab. Left on <body>, keys.svelte.ts would send Enter or j/k to the host list.
	$effect.pre(() => {
		const ids = new Set(agent.requests.map((r) => r.id));
		const card = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>("[data-agent-request]");
		if (card && !ids.has(card.dataset.agentRequest ?? "")) focusContent();
	});

	function onCardKey(e: KeyboardEvent, r: AgentRequest) {
		if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
			e.preventDefault();
			e.stopPropagation();
			void answer(r, true);
		} else if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
			e.preventDefault();
			e.stopPropagation();
			void answer(r, false);
		}
	}

	function subject(r: AgentRequest): string {
		if (r.kind === "command") return r.command;
		if (r.kind === "sensitive") return r.path;
		return "";
	}
</script>

{#if agent.requests.length}
	<div
		class="pointer-events-none fixed right-3 bottom-9 z-40 flex w-[min(420px,calc(100vw-1.5rem))] flex-col items-stretch gap-2"
		aria-label="Agent requests"
		role="region"
	>
		{#each shown as r (r.id)}
			{@const text = subject(r)}
			{@const expiring = r.expiresAt - now < 15_000}
			<!-- The card catches Ctrl+Enter and Esc from its own buttons and note field only. -->
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<section
				data-agent-request={r.id}
				class="pointer-events-auto flex flex-col gap-2.5 rounded-xl bg-[var(--solid-paper-2)] p-3.5 text-[13px] shadow-(--shadow-float) ring-1 ring-foreground/[0.08] focus-within:ring-signal/50"
				aria-label={requestTitle(r)}
				onkeydown={(e) => onCardKey(e, r)}
				transition:fly={{ y: 12, duration: 160 }}
			>
				<header class="flex items-start gap-2.5">
					<span class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-signal-soft text-signal-text" aria-hidden="true">
						<BotIcon class="size-3.5" />
					</span>
					<div class="min-w-0 flex-1">
						<h3 class="font-semibold break-words text-foreground"><Revealed text={requestTitle(r)} /></h3>
						<p class="measured text-[11.5px] break-all text-muted-foreground">
							<Revealed text={r.clientName} />{#if r.alias}<span class="text-muted-foreground/60"> · </span><Revealed text={r.alias} />{/if}{#if r.tool}<span class="text-muted-foreground/60"> · </span><Revealed text={r.tool} />{/if}
						</p>
					</div>
					<span
						class="measured shrink-0 text-[11.5px] tabular-nums {expiring ? 'text-warn' : 'text-muted-foreground'}"
						title="Declined automatically when the time runs out"
					>
						{left(r)}
					</span>
				</header>

				{#if text}
					<!-- Unshortened, with every control and invisible character spelled out. -->
					<!-- tabindex -1: a scrollable box is focusable in Chromium and would come before Decline. -->
					<pre
						tabindex="-1"
						class="measured max-h-48 overflow-y-auto rounded-lg bg-foreground/[0.05] px-2.5 py-2 font-mono text-[12px] leading-relaxed break-all whitespace-pre-wrap text-foreground"><Revealed {text} /></pre>
				{/if}

				{#if r.reason}
					<p class="text-[12px] leading-snug text-ink-2">
						<span class="text-muted-foreground">Reason:</span>
						<Revealed text={r.reason} />
					</p>
				{/if}

				<div class="flex items-center gap-2">
					<span class="mr-auto hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
						<Kbd>esc</Kbd> decline · <Kbd>ctrl ↵</Kbd> allow
					</span>
					<!-- Decline is first in tab order and carries the primary look: it is the safe default. -->
					<Button size="sm" disabled={busy[r.id]} onclick={() => void answer(r, false)}>
						Decline
					</Button>
					<Button variant="outline" size="sm" disabled={busy[r.id]} onclick={() => void answer(r, true)}>
						Allow
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label="Add a note for the agent"
						title="Note for the agent, sent with Decline"
						aria-pressed={!!noteOpen[r.id]}
						onclick={() => (noteOpen[r.id] = !noteOpen[r.id])}
					>
						<MessageSquareIcon />
					</Button>
				</div>

				{#if noteOpen[r.id]}
					<input
						bind:value={notes[r.id]}
						maxlength="200"
						placeholder="Why not? Sent to the agent with Decline"
						aria-label="Note for the agent"
						spellcheck="false"
						autocomplete="off"
						class="h-7 w-full rounded-md bg-foreground/[0.05] px-2.5 text-[12px] outline-none ring-1 ring-foreground/[0.08] placeholder:text-muted-foreground focus:ring-signal/50"
						onkeydown={(e) => {
							if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
								e.preventDefault();
								e.stopPropagation();
								void answer(r, false);
							}
						}}
					/>
				{/if}
			</section>
		{/each}
		{#if more > 0}
			<div class="pointer-events-auto self-end rounded-md bg-[var(--solid-paper-2)] px-2 py-1 text-[11.5px] text-muted-foreground shadow-(--shadow-float)">
				+{more} more waiting
			</div>
		{/if}
	</div>
{/if}
