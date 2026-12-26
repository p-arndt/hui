<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import CornerDownLeftIcon from "@lucide/svelte/icons/corner-down-left";
	import { Button } from "$lib/components/ui/button";
	import { ws } from "$lib/state/workspace.svelte";
	import { Kbd } from "$lib/components/ui/kbd";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { addressOf } from "$lib/status";
	import { keys } from "$lib/keys.svelte";
	import Drift from "$lib/components/season/Drift.svelte";
	import { cn } from "$lib/utils";

	/** Pinned hosts first, then the most recently used. */
	const recent = $derived(
		[...ws.hosts]
			.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastConnect - a.lastConnect)
			.slice(0, 5),
	);

	// The palette already sits in the top bar's search field, so it is not repeated here.
	const hints = $derived(
		[
			{ keys: keys.label("tab.new-shell"), label: "New shell" },
			{ keys: keys.label("tab.files"), label: "Files" },
			{ keys: keys.label("tab.next"), label: "Next tab" },
		].filter((h) => h.keys),
	);
</script>

<div class="relative isolate flex h-full flex-col items-center justify-center px-10 pb-[8vh]">
	<Drift />
	<div class="flex w-full max-w-md flex-col">
		<div class="flex flex-col gap-2">
			<h1 class="text-[22px] font-semibold tracking-[-0.02em] text-foreground">Pick a server</h1>
			<p class="text-[13.5px] leading-relaxed text-muted-foreground">
				One connection per host — shells, files and tunnels all ride on it.
			</p>
		</div>

		<div class="mt-6 flex flex-wrap gap-2">
			<Button size="sm" onclick={() => ws.editHost(null)}><PlusIcon /> New host</Button>
			<Button size="sm" variant="ghost" class="text-muted-foreground hover:text-foreground" onclick={() => void ws.importConfig()}>
				Import ~/.ssh/config
			</Button>
		</div>

		{#if recent.length}
			<div class="mt-8">
				<p class="mb-2 px-1 text-[11px] font-medium tracking-[0.08em] text-muted-foreground/80 uppercase">Recent</p>
				<div class="flex flex-col rounded-xl bg-foreground/3.5 p-1">
					{#each recent as h (h.alias)}
						{@const selected = ws.selected === h.alias}
						<button
							type="button"
							class={cn(
								"group flex h-10 items-center gap-3 rounded-lg px-3 text-left transition-colors duration-(--dur-micro) hover:bg-foreground/5",
								selected && "bg-foreground/6",
							)}
							onclick={() => void ws.open(h.alias)}
						>
							<StatusDot status={ws.statuses[h.alias]} class={cn(!ws.statuses[h.alias] && "opacity-50")} />
							<span class="truncate text-[13px] font-medium text-foreground">{h.alias}</span>
							<span class="measured min-w-0 truncate text-[11.5px] text-muted-foreground/80">
								{addressOf(h, false)}
							</span>
							<span class="ml-auto flex shrink-0 items-center gap-2 text-muted-foreground">
								{#if h.pinned}
									<span class="text-[11px] text-muted-foreground/70">Pinned</span>
								{/if}
								<CornerDownLeftIcon
									class={cn(
										"size-3.5 opacity-0 transition-opacity duration-(--dur-micro) group-hover:opacity-70",
										selected && "opacity-70",
									)}
								/>
							</span>
						</button>
					{/each}
				</div>
			</div>
		{/if}

		{#if hints.length}
			<div class="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-[12px] text-muted-foreground">
				{#each hints as hint (hint.keys)}
					<span class="flex items-center gap-2">
						<Kbd>{hint.keys}</Kbd>
						{hint.label}
					</span>
				{/each}
			</div>
		{/if}
	</div>
</div>
