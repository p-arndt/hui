<script lang="ts">
	// Every terminal colour scheme as a small tile in its own colours, hui first.
	import * as ToggleGroup from "$lib/components/ui/toggle-group";
	import { SCHEMES } from "$lib/components/terminal/schemes";
	import { huiPalette, terminalFrame } from "$lib/components/terminal/theme";
	import { settings } from "$lib/state/settings.svelte";

	const ANSI = ["red", "green", "yellow", "blue", "magenta", "cyan"] as const;

	const choices = $derived([
		{
			id: "hui",
			label: "hui",
			colors: { ...huiPalette(settings.terminalStyle, settings.theme), background: terminalFrame(settings.terminalStyle, "hui") },
		},
		...SCHEMES,
	]);
</script>

<ToggleGroup.Root
	type="single"
	bind:value={() => settings.colorScheme, (colorScheme) => colorScheme && settings.set({ colorScheme })}
	aria-label="Colour scheme"
	class="grid w-full grid-cols-5 gap-2.5"
>
	{#each choices as c (c.id)}
		<ToggleGroup.Item value={c.id} class="art-choice h-auto min-w-0 rounded-lg! p-0! hover:bg-transparent data-[state=on]:bg-transparent">
			<span
				class="art-tile flex h-13! w-full min-w-0 flex-col items-start justify-center gap-1.5 px-2.5"
				style:background={c.colors.background}
				style:color={c.colors.foreground}
			>
				<span class="w-full truncate text-left text-[11.5px] leading-none font-medium">{c.label}</span>
				<span class="flex gap-1" aria-hidden="true">
					{#each ANSI as name (name)}
						<span class="size-2 rounded-full" style:background={c.colors[name]}></span>
					{/each}
				</span>
			</span>
		</ToggleGroup.Item>
	{/each}
</ToggleGroup.Root>
