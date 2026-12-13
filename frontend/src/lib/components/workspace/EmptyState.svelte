<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import { Button } from "$lib/components/ui/button";
	import { ws } from "$lib/state/workspace.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Kbd } from "$lib/components/ui/kbd";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { addressOf } from "$lib/status";
	import { keys } from "$lib/keys.svelte";

	/** Pinned hosts first, then the most recently used. */
	const recent = $derived(
		[...ws.hosts]
			.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastConnect - a.lastConnect)
			.slice(0, 5),
	);

	const hints = $derived(
		[
			{ keys: keys.label("app.palette"), label: "Command palette" },
			{ keys: keys.label("tab.new-shell"), label: "New shell" },
			{ keys: keys.label("tab.files"), label: "Files" },
			{ keys: keys.label("tab.next"), label: "Next tab" },
		].filter((h) => h.keys),
	);
</script>

<div class="flex h-full flex-col items-center justify-center px-10 pb-[10vh]">
	<div class="flex w-full max-w-sm flex-col gap-5">
		<div class="flex flex-col gap-1.5">
			<h1 class="text-xl font-medium tracking-[-0.015em]">Pick a server</h1>
			<p class="text-ink-2">
				hop keeps one connection per host — shells, files and tunnels ride on it.
			</p>
		</div>

		<div class="flex flex-wrap gap-2">
			<Button size="sm" onclick={() => ws.editHost(null)}><PlusIcon /> New host</Button>
			<Button size="sm" variant="outline" onclick={() => void ws.importConfig()}>
				Import ~/.ssh/config
			</Button>
		</div>

		{#if recent.length}
			<div class="flex flex-col">
				{#each recent as h (h.alias)}
					<button
						type="button"
						class="-mx-2 flex h-10 items-center gap-3 rounded-md px-2 text-left text-ink-2 transition-colors duration-(--dur-micro) hover:bg-hover hover:text-foreground"
						onclick={() => void ws.openShell(h.alias)}
					>
						<StatusDot status={ws.statuses[h.alias]} />
						<span class="truncate font-medium">{h.alias}</span>
						<span class="measured min-w-0 truncate text-xs text-muted-foreground">
							{addressOf(h, false)}
						</span>
						<span class="ml-auto flex shrink-0 items-center gap-2">
							{#if h.pinned}
								<Badge>pinned</Badge>
							{/if}
							{#if ws.selected === h.alias}
								<Kbd>Enter</Kbd>
							{/if}
						</span>
					</button>
				{/each}
			</div>
		{/if}

		<div class="flex flex-col">
			{#each hints as hint (hint.keys)}
				<div class="-mx-2 flex h-9 items-center gap-3 px-2 text-ink-2">
					<span>{hint.label}</span>
					<Kbd class="ml-auto">{hint.keys}</Kbd>
				</div>
			{/each}
		</div>
	</div>
</div>
