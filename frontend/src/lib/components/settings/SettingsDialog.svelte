<script lang="ts">
	import ImageUpIcon from "@lucide/svelte/icons/image-up";
	import * as Dialog from "$lib/components/ui/dialog";
	import * as Field from "$lib/components/ui/field";
	import * as Tabs from "$lib/components/ui/tabs";
	import * as ToggleGroup from "$lib/components/ui/toggle-group";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Slider } from "$lib/components/ui/slider";
	import { Switch } from "$lib/components/ui/switch";
	import BackdropArt from "$lib/components/BackdropArt.svelte";
	import Segmented from "$lib/components/common/Segmented.svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import { LEADER_LABEL, settings, type CursorStyle, type LeaderKey } from "$lib/state/settings.svelte";
	import { appearance } from "$lib/state/appearance.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import type { Art, Background } from "$lib/appearance";

	const ARTS: { value: Art; label: string }[] = [
		{ value: "aurora", label: "Aurora" },
		{ value: "dusk", label: "Dusk" },
		{ value: "contours", label: "Contours" },
		{ value: "tide", label: "Tide" },
		{ value: "nebula", label: "Nebula" },
		{ value: "ember", label: "Ember" },
	];
	const THEMES = [
		{ value: "dark", label: "Dark" },
		{ value: "light", label: "Light" },
	] as const;
	const CURSORS: { value: CursorStyle; label: string }[] = [
		{ value: "block", label: "Block" },
		{ value: "bar", label: "Bar" },
		{ value: "underline", label: "Underline" },
	];
	const LEADERS = (["ctrl+o", "ctrl+space", "ctrl+b", "off"] as const).map((k) => ({
		value: k,
		label: LEADER_LABEL[k],
	}));
	const TOGGLES = [
		{ key: "cursorBlink", label: "Blink cursor" },
		{ key: "vimKeys", label: "Vim keys in lists (j k h l, gg G)" },
		{ key: "editorVim", label: "Vim mode in the file editor (:w saves)" },
	] as const;

	let section = $state("appearance");
	let fileError = $state("");
	let fileInput = $state<HTMLInputElement | null>(null);
	const error = $derived(fileError || appearance.error);
	const isDark = $derived(settings.theme === "dark");

	function chooseImage(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = "";
		if (!file) return;
		if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2_000_000) {
			fileError = "Choose a PNG, JPEG or WebP image up to 2 MB.";
			return;
		}
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result !== "string") return;
			fileError = "";
			appearance.set({ image: reader.result, background: "custom" });
		};
		reader.onerror = () => (fileError = "Could not read the image.");
		reader.readAsDataURL(file);
	}

	function pickBackground(value: string) {
		if (!value) return;
		// The photo tile opens the file picker until there is a photo to show.
		if (value === "custom" && !appearance.image) fileInput?.click();
		else appearance.set({ background: value as Background });
	}

	function setScrollback(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const n = Math.round(Number(input.value));
		if (Number.isFinite(n)) settings.set({ scrollback: Math.min(100000, Math.max(500, n)) });
		input.value = String(settings.scrollback);
	}

	function setEditor(e: Event) {
		const value = (e.currentTarget as HTMLInputElement).value.trim();
		settings.set({ editor: value || "vim" });
	}
</script>

{#snippet heading(text: string, aside?: string)}
	<div class="flex items-baseline justify-between gap-3">
		<h3 class="text-[13px] font-medium text-muted-foreground">{text}</h3>
		{#if aside}<span class="measured text-xs text-muted-foreground">{aside}</span>{/if}
	</div>
{/snippet}

	{#snippet tile(value: Background, label: string)}
		<ToggleGroup.Item
			{value}
			class="art-choice flex h-auto flex-col items-stretch gap-1.5 rounded-lg! p-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-transparent data-[state=on]:font-medium data-[state=on]:text-foreground"
		>
			{#if value === "none"}
				<span class="art-tile block bg-chrome"></span>
			{:else if value === "custom" && !appearance.image}
				<span class="art-tile grid place-items-center text-muted-foreground"><ImageUpIcon class="size-4" /></span>
			{:else}
				<BackdropArt variant={value} class="art-tile" />
			{/if}
			<span>{label}</span>
		</ToggleGroup.Item>
	{/snippet}

<Dialog.Root bind:open={ws.settingsOpen}>
	<Dialog.Content class="sm:max-w-[640px]">
		<Dialog.Header>
			<Dialog.Title>Settings</Dialog.Title>
			<Dialog.Description>Changes apply right away.</Dialog.Description>
		</Dialog.Header>

		<Tabs.Root bind:value={section} class="gap-5">
			<Tabs.List class="w-full">
				<Tabs.Trigger value="appearance">Appearance</Tabs.Trigger>
				<Tabs.Trigger value="terminal">Terminal</Tabs.Trigger>
			</Tabs.List>

			<Tabs.Content value="appearance" class="flex flex-col gap-6">
				<section class="flex flex-col gap-2.5">
					{@render heading("Theme")}
					<Segmented
						label="Theme"
						options={THEMES}
						value={settings.theme}
						onchange={(theme) => settings.set({ theme })}
					/>
				</section>

				<section class="flex flex-col gap-2.5">
					{@render heading("Background", isDark ? undefined : "Shown in dark mode")}
					<p class="-mt-1 text-xs text-muted-foreground">In dark mode the accent colour follows the background.</p>
					<ToggleGroup.Root
						type="single"
						bind:value={() => appearance.background, pickBackground}
						aria-label="Background"
						class="grid w-full grid-cols-4 gap-x-2.5 gap-y-3"
					>
						{#each ARTS as art (art.value)}
							{@render tile(art.value, art.label)}
						{/each}
						{@render tile("custom", "Photo")}
						{@render tile("none", "None")}
					</ToggleGroup.Root>
					{#if appearance.image}
						<Button variant="link" size="xs" class="self-start px-0 text-muted-foreground" onclick={() => fileInput?.click()}>
							Choose another photo…
						</Button>
					{/if}
					<input
						bind:this={fileInput}
						class="hidden"
						type="file"
						accept="image/png,image/jpeg,image/webp"
						onchange={chooseImage}
					/>
				</section>

				<section class="flex flex-col gap-3">
					{@render heading("Glass", `${appearance.glass}%`)}
					<Slider
						type="single"
						aria-label="Glass"
						min={0}
						max={100}
						step={5}
						disabled={!isDark || appearance.background === "none"}
						value={appearance.glass}
						onValueChange={(glass) => appearance.set({ glass })}
					/>
				</section>

				{#if error}<p role="alert" class="text-sm text-bad">{error}</p>{/if}
			</Tabs.Content>

			<Tabs.Content value="terminal" class="flex flex-col gap-6">
				<section class="flex flex-col gap-3">
					{@render heading("Font size", `${settings.fontSize}px`)}
					<Slider
						type="single"
						aria-label="Font size"
						min={9}
						max={24}
						step={1}
						value={settings.fontSize}
						onValueChange={(fontSize) => settings.set({ fontSize })}
					/>
				</section>

				<section class="flex flex-col gap-2.5">
					{@render heading("Cursor")}
					<Segmented
						label="Cursor style"
						options={CURSORS}
						value={settings.cursorStyle}
						onchange={(cursorStyle) => settings.set({ cursorStyle })}
					/>
				</section>

				<section class="flex flex-col gap-2.5">
					{@render heading("Leader key")}
					<Segmented
						label="Leader key"
						options={LEADERS}
						value={settings.leaderKey}
						onchange={(leaderKey: LeaderKey) => settings.set({ leaderKey })}
					/>
					<p class="text-xs text-muted-foreground">
						Then one key opens a menu of actions. The Ctrl+Shift shortcuts always work; in the editor's vim mode
						Ctrl+O stays vim's jump back.
					</p>
				</section>

				<section class="flex flex-col gap-3">
					{#each TOGGLES as t (t.key)}
						<Field.Field orientation="horizontal">
							<Field.Label for="setting-{t.key}" class="flex-1 text-[13px] font-normal text-ink-2">{t.label}</Field.Label>
							<Switch
								id="setting-{t.key}"
								checked={settings[t.key]}
								onCheckedChange={(v) => settings.set({ [t.key]: v })}
							/>
						</Field.Field>
					{/each}
				</section>

				<div class="grid grid-cols-2 gap-4">
					<Field.Field>
						<Field.Label for="terminal-scrollback" class="text-[13px] text-muted-foreground">Scrollback lines</Field.Label>
						<Input
							id="terminal-scrollback"
							type="number"
							min="500"
							max="100000"
							step="500"
							class="measured"
							value={settings.scrollback}
							onchange={setScrollback}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="terminal-editor" class="text-[13px] text-muted-foreground">Remote editor</Field.Label>
						<Input
							id="terminal-editor"
							class="measured"
							autocomplete="off"
							spellcheck={false}
							value={settings.editor}
							onchange={setEditor}
						/>
						<Field.Description class="text-xs">Runs on the server, e.g. vim, nano, hx</Field.Description>
					</Field.Field>
				</div>
			</Tabs.Content>
		</Tabs.Root>

		<div class="flex items-center gap-3 border-t pt-4 text-xs text-muted-foreground">
			<span class="measured">hui {updater.version || "…"}</span>
			<span>·</span>
			<span class="min-w-0 truncate">shares hosts with hop (~/.ssh/hop.config)</span>
			<Button
				variant="ghost"
				size="xs"
				class="ml-auto shrink-0"
				disabled={updater.busy}
				onclick={() => void updater.checkForUpdates()}
			>
				Check for updates
			</Button>
		</div>
	</Dialog.Content>
</Dialog.Root>
