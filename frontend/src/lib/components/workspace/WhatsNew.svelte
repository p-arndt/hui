<script lang="ts">
	// CHANGELOG.md inside the app, one release at a time. Each release has one of hui's own backgrounds as its cover.
	import { Browser } from "@wailsio/runtime";
	import XIcon from "@lucide/svelte/icons/x";
	import BackdropArt from "$lib/components/BackdropArt.svelte";
	import { ARTS } from "$lib/components/settings/catalog";
	import { fade } from "svelte/transition";
	import Glide from "$lib/components/common/Glide.svelte";
	import { Checkbox } from "$lib/components/ui/checkbox";
	import * as Dialog from "$lib/components/ui/dialog";
	import * as Tabs from "$lib/components/ui/tabs";
	import { headline, newerThan, parseChangelog, type Piece, type Release } from "$lib/changelog";
	import { settings } from "$lib/state/settings.svelte";
	import { whatsNew } from "$lib/state/whats-new.svelte";
	import { ws } from "$lib/state/workspace.svelte";

	const long = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });
	const short = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

	/** Counted from the oldest, so a release keeps its cover when newer ones follow. */
	const cover = (total: number, i: number) => ARTS[(total - 1 - i) % ARTS.length].value;
	const label = (group: string) => (group === "Added" ? "New" : group);

	/** A tab restored after an update may ask for a password: the changelog waits until that is answered. */
	const asking = $derived(ws.authQueue.length > 0 || ws.hostKey !== null);

	/** The version on show, "" for the newest. */
	let picked = $state("");

	const load = () => import("../../../../../CHANGELOG.md?raw").then((m) => parseChangelog(m.default));
</script>

{#snippet entry(pieces: Piece[])}
	{#each pieces as p, i (i)}{#if p.href}<button type="button" class="underline underline-offset-2 hover:text-foreground" onclick={() => void Browser.OpenURL(p.href!)}>{p.text}</button>{:else if p.code}<code class="rounded bg-foreground/8 px-1 py-0.5 font-mono text-[0.92em]">{p.text}</code>{:else}{p.text}{/if}{/each}
{/snippet}

<!-- One layer above the settings, which open it too (see UpdateButton). -->
<Dialog.Root bind:open={() => whatsNew.open && !asking, (o) => (whatsNew.open = o)}>
	<Dialog.Content
		class="z-60 h-[min(660px,calc(100vh-4rem))] grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-[min(840px,calc(100vw-2rem))]"
		overlayClass="z-60"
		showCloseButton={false}
	>
		{#await load() then releases}
			{@const fresh = newerThan(releases, whatsNew.since)}
			{@const shown = Math.max(0, releases.findIndex((r) => r.version === picked))}
			<!-- The cover's colours, out of focus, light the whole dialog; they cross-fade from release to release.
			     Small and scaled up: the blur costs a hundredth that way. -->
			{#key shown}
				<div class="pointer-events-none absolute inset-0 overflow-hidden opacity-40" aria-hidden="true" transition:fade={{ duration: 450 }}>
					<BackdropArt variant={cover(releases.length, shown)} class="absolute top-[45%] left-[45%] size-[10%] -scale-x-1250 scale-y-1250 blur-[7px] saturate-150 will-change-transform" />
				</div>
			{/key}
			<Tabs.Root bind:value={() => picked || releases[0]?.version, (v) => (picked = v)} orientation="vertical" class="relative min-h-0 gap-0">
				<!-- The list loads after the dialog has placed the focus, so it takes it over: the arrow keys then work at once. -->
				<nav {@attach (el) => el.querySelector<HTMLElement>("[role=tab]")?.focus()} class="flex w-52 shrink-0 flex-col p-4">
					<Dialog.Title class="px-3 pt-1.5 pb-5 text-[15px]">What's new</Dialog.Title>
					<Dialog.Description class="sr-only">Pick a version to read what changed in it.</Dialog.Description>
					<Tabs.List variant="line" class="relative min-h-0 w-full flex-1 items-stretch justify-start gap-0.5 overflow-x-hidden overflow-y-auto p-0">
						<Glide index={shown} />
						{#each releases as r (r.version)}
							<Tabs.Trigger
								value={r.version}
								class="group/row h-9 flex-none justify-between! rounded-[10px] px-3 text-[14.5px] font-medium tracking-[-0.01em] text-foreground/70 proportional-nums after:hidden data-active:border-transparent data-active:bg-transparent! data-active:text-foreground"
							>
								{r.version}
								{#if r.date}<span class="text-xs font-normal tracking-normal text-foreground/60 transition-colors group-data-active/row:text-foreground/80">{short.format(new Date(r.date))}</span>{/if}
							</Tabs.Trigger>
						{/each}
					</Tabs.List>
					<label class="mt-3 flex items-center gap-2.5 px-3 py-1 text-xs text-foreground/70 transition-colors duration-(--dur-micro) hover:text-foreground">
						<Checkbox bind:checked={() => !settings.showWhatsNew, (off) => settings.set({ showWhatsNew: !off })} />
						Don't show again
					</label>
				</nav>

				{#each releases as r, i (r.version)}
					<Tabs.Content value={r.version} class="flex min-h-0 min-w-0 flex-1 flex-col outline-none motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in-0">
						{#if i === shown}
						<!-- Mirrored: the scenes have their motif on the left, where the version stands. -->
						<header class="relative h-52 shrink-0 overflow-hidden [@media(max-height:600px)]:h-40">
							<div class="absolute inset-0 overflow-hidden mask-[linear-gradient(black_45%,transparent),linear-gradient(to_right,transparent,black_45%)] mask-intersect">
								<BackdropArt variant={cover(releases.length, i)} class="absolute inset-x-0 -top-10 aspect-12/11 -scale-x-100" />
							</div>
							<div class="absolute inset-x-8 bottom-5 text-foreground">
								<h3 class="text-[64px] leading-none font-semibold tracking-[-0.045em] proportional-nums">{r.version}</h3>
								<p class="mt-2 text-[13px]">
									{#if r.date}{long.format(new Date(r.date))}{/if}{#if i < fresh}, new since your last update{/if}
								</p>
							</div>
						</header>
						<div class="flex min-h-0 flex-1 flex-col gap-9 overflow-y-auto px-8 pt-7 pb-10 select-text">
							{#each r.groups as g (g.title)}
								{@const fixes = g.title === "Fixed"}
								<section>
									<h4 class="text-lg leading-none font-semibold tracking-[-0.015em] text-foreground">{label(g.title)}</h4>
									<ul class={["mt-4 flex max-w-[64ch] flex-col text-[13px] leading-relaxed text-ink-2", fixes ? "gap-2.5" : "gap-4"]}>
										{#each g.items as item, n (n)}
											{@const { title, text } = headline(item)}
											<li class="wrap-break-word">
												<p class={fixes ? undefined : "text-[14px] leading-snug font-medium text-foreground"}>{@render entry(title)}</p>
												{#if text.length}<p class={fixes ? "text-muted-foreground" : "mt-1"}>{@render entry(text)}</p>{/if}
											</li>
										{/each}
									</ul>
								</section>
							{/each}
						</div>
						{/if}
					</Tabs.Content>
				{/each}
			</Tabs.Root>
			<Dialog.Close class="absolute top-3 right-3 grid size-7 place-items-center rounded-md bg-background/60 text-foreground transition-colors duration-(--dur-micro) hover:bg-background/90">
				<XIcon class="size-4" />
				<span class="sr-only">Close</span>
			</Dialog.Close>
		{:catch}
			<Dialog.Title class="p-6">What's new</Dialog.Title>
			<p role="alert" class="px-6 pb-6 text-[13px] text-muted-foreground">The changelog could not be loaded. Restart hui and try again.</p>
		{/await}
	</Dialog.Content>
</Dialog.Root>
