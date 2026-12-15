<script lang="ts">
	import ImageUpIcon from "@lucide/svelte/icons/image-up";
	import PaletteIcon from "@lucide/svelte/icons/palette";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import KeyboardIcon from "@lucide/svelte/icons/keyboard";
	import InfoIcon from "@lucide/svelte/icons/info";
	import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
	import Minimize2Icon from "@lucide/svelte/icons/minimize-2";
	import type { Snippet } from "svelte";
	import * as Dialog from "$lib/components/ui/dialog";
	import * as Tabs from "$lib/components/ui/tabs";
	import * as ToggleGroup from "$lib/components/ui/toggle-group";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Slider } from "$lib/components/ui/slider";
	import { Switch } from "$lib/components/ui/switch";
	import BackdropArt from "$lib/components/BackdropArt.svelte";
	import VersionBadge from "./VersionBadge.svelte";
	import Segmented from "$lib/components/common/Segmented.svelte";
	import * as Select from "$lib/components/ui/select";
	import { ws } from "$lib/state/workspace.svelte";
	import { GLASS_MAX, HOST_ROW_FIELDS, settings, type CursorStyle, type HostRowField, type SidebarStyle, type TerminalStyle } from "$lib/state/settings.svelte";
	import ShortcutsEditor from "./ShortcutsEditor.svelte";
	import ComboInput from "$lib/components/common/ComboInput.svelte";
	import { appearance } from "$lib/state/appearance.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import { canSeeDesktop, type Art, type Background } from "$lib/appearance";

	const ARTS: { value: Art; label: string }[] = [
		{ value: "aurora", label: "Aurora" },
		{ value: "dusk", label: "Dusk" },
		{ value: "contours", label: "Contours" },
		{ value: "tide", label: "Tide" },
		{ value: "nebula", label: "Nebula" },
		{ value: "ember", label: "Ember" },
	];
	const SIDEBARS: { value: SidebarStyle; label: string }[] = [
		{ value: "activity", label: "Hosts + open tabs" },
		{ value: "compact", label: "Hosts only" },
	];
	/** Six choices, some long: a dropdown, not a segmented control. */
	const HOST_ROW_LABELS: Record<HostRowField, string> = {
		none: "Nothing",
		hostname: "Hostname",
		target: "user@host:port",
		description: "Description",
		tags: "Tags",
		group: "Group",
	};
	const THEMES = [
		{ value: "dark", label: "Dark" },
		{ value: "light", label: "Light" },
	] as const;
	const TERMINAL_LOOKS: { value: TerminalStyle; label: string }[] = [
		{ value: "dark", label: "Dark" },
		{ value: "match", label: "Match app" },
		{ value: "glass", label: "Glass" },
	];
	const CURSORS: { value: CursorStyle; label: string }[] = [
		{ value: "block", label: "Block" },
		{ value: "bar", label: "Bar" },
		{ value: "underline", label: "Underline" },
	];
	/** The usual terminal editors; any other command can still be typed. */
	const EDITORS = [
		{ value: "vim", hint: "Vim" },
		{ value: "nvim", hint: "Neovim" },
		{ value: "nano", hint: "simple" },
		{ value: "hx", hint: "Helix" },
		{ value: "micro", hint: "desktop-style keys" },
		{ value: "emacs -nw", hint: "Emacs" },
		{ value: "vi", hint: "on every server" },
	];
	const SECTIONS = [
		{ value: "appearance", label: "Appearance", hint: "Theme, background and how much of it shows through.", icon: PaletteIcon },
		{ value: "terminal", label: "Terminal", hint: "Font, cursor and what opens files on the server.", icon: SquareTerminalIcon },
		{ value: "keyboard", label: "Keyboard", hint: "Shortcuts, the leader chord and vim-style keys.", icon: KeyboardIcon },
		{ value: "about", label: "About", hint: "Version and updates.", icon: InfoIcon },
	] as const;

	let section = $state<string>("appearance");
	/** Maximised: the whole window, for the shortcut table and keybindings.json. */
	let wide = $state(false);
	const current = $derived(SECTIONS.find((x) => x.value === section) ?? SECTIONS[0]);
	let fileError = $state("");
	let fileInput = $state<HTMLInputElement | null>(null);
	const error = $derived(fileError || appearance.error);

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

</script>

<!-- One setting: what it is on the left, its control on the right. -->
<!-- Dividers are drawn per row, not as a group border, so they stay inset from the edges. -->
{#snippet row(title: string, hint: string | undefined, control: Snippet, forId?: string)}
	<div class="relative flex min-h-14 items-center gap-6 px-4 py-3 before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-foreground/[0.06] first:before:hidden">
		<div class="min-w-0 flex-1">
			{#if forId}
				<label for={forId} class="block text-[13px] font-medium text-foreground">{title}</label>
			{:else}
				<div class="text-[13px] font-medium text-foreground">{title}</div>
			{/if}
			{#if hint}<p class="mt-0.5 text-[12px] leading-snug text-muted-foreground">{hint}</p>{/if}
		</div>
		<div class="flex shrink-0 items-center gap-3">{@render control()}</div>
	</div>
{/snippet}

{#snippet group(title: string, rows: Snippet)}
	<section class="flex flex-col gap-2">
		<h3 class="section-label px-1">{title}</h3>
		<div class="rounded-xl bg-foreground/[0.035] ring-1 ring-foreground/[0.04]">{@render rows()}</div>
	</section>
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
	<!-- Opening must not land the focus ring on the first section; the panel takes focus instead. -->
	<Dialog.Content
		class={[
			"gap-0 overflow-hidden p-0 transition-[width,height,max-width] duration-200 ease-out",
			wide
				? "h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] sm:max-w-[calc(100vw-2rem)]"
				: "h-[min(720px,calc(100vh-4rem))] sm:max-w-[min(980px,calc(100vw-4rem))]",
		]}
		onOpenAutoFocus={(e) => e.preventDefault()}
	>
		<input bind:this={fileInput} class="hidden" type="file" accept="image/png,image/jpeg,image/webp" onchange={chooseImage} />
		<Tabs.Root bind:value={section} orientation="vertical" class="min-h-0 flex-1 gap-0">
			<!-- Navigation -->
			<nav class="flex w-48 shrink-0 flex-col gap-4 bg-foreground/[0.02] p-3">
				<Dialog.Title class="px-2.5 pt-1 text-[13px] font-semibold text-foreground">Settings</Dialog.Title>
				<Tabs.List variant="line" class="w-full items-stretch gap-0.5 p-0">
					{#each SECTIONS as s (s.value)}
						{@const Icon = s.icon}
						<Tabs.Trigger
							value={s.value}
							class="h-8 justify-start gap-2.5 rounded-md px-2.5 text-[13px] font-normal text-muted-foreground transition-colors duration-(--dur-micro) after:hidden hover:bg-foreground/[0.05] hover:text-foreground data-active:border-transparent data-active:bg-foreground/[0.08]! data-active:font-medium data-active:text-foreground"
						>
							<Icon class="size-4 opacity-80" />
							{s.label}
						</Tabs.Trigger>
					{/each}
				</Tabs.List>
			</nav>

			<!-- Content: fixed height, so switching sections does not resize the dialog. -->
			<div class="flex min-h-0 min-w-0 flex-1 flex-col">
				<header class="flex shrink-0 items-start gap-3 pt-7 pr-16 pb-5 pl-8">
					<div class="min-w-0 flex-1">
						<h2 class="text-[17px] font-semibold tracking-[-0.01em] text-foreground">{current.label}</h2>
						<Dialog.Description class="mt-1 text-[13px] text-muted-foreground">{current.hint} Changes apply right away.</Dialog.Description>
					</div>
					<!-- Sits left of the close button: room for the shortcut table and the JSON editor. -->
					<button
						type="button"
						class="absolute top-3 right-12 grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
						aria-label={wide ? "Restore Settings size" : "Maximise Settings"}
						title={wide ? "Restore size" : "Maximise"}
						onclick={() => (wide = !wide)}
					>
						{#if wide}<Minimize2Icon class="size-3.5" />{:else}<Maximize2Icon class="size-3.5" />{/if}
					</button>
				</header>

				<div class="min-h-0 flex-1 overflow-y-auto px-8 pb-8">
					<Tabs.Content value="appearance" class="outline-none">
						<div class="flex max-w-2xl flex-col gap-7">
						{#snippet themeCtl()}
							<Segmented class="w-48" label="Theme" options={THEMES} value={settings.theme} onchange={(theme) => settings.set({ theme })} />
						{/snippet}
						{#snippet sidebarCtl()}
							<Segmented
								class="w-64"
								label="Sidebar style"
								options={SIDEBARS}
								value={settings.sidebarStyle}
								onchange={(sidebarStyle: SidebarStyle) => settings.set({ sidebarStyle })}
							/>
						{/snippet}
						{#snippet hostSideCtl()}
							<Select.Root type="single" value={settings.hostRowSide} onValueChange={(v) => settings.set({ hostRowSide: v as HostRowField })}>
								<Select.Trigger id="setting-hostRowSide" size="sm" class="w-48">{HOST_ROW_LABELS[settings.hostRowSide]}</Select.Trigger>
								<Select.Content>
									{#each HOST_ROW_FIELDS as f (f)}
										<Select.Item value={f} label={HOST_ROW_LABELS[f]}>{HOST_ROW_LABELS[f]}</Select.Item>
									{/each}
								</Select.Content>
							</Select.Root>
						{/snippet}
						{#snippet hostSecondCtl()}
							<Select.Root type="single" value={settings.hostRowSecond} onValueChange={(v) => settings.set({ hostRowSecond: v as HostRowField })}>
								<Select.Trigger id="setting-hostRowSecond" size="sm" class="w-48">{HOST_ROW_LABELS[settings.hostRowSecond]}</Select.Trigger>
								<Select.Content>
									{#each HOST_ROW_FIELDS as f (f)}
										<Select.Item value={f} label={HOST_ROW_LABELS[f]}>{HOST_ROW_LABELS[f]}</Select.Item>
									{/each}
								</Select.Content>
							</Select.Root>
						{/snippet}
						{#snippet generalRows()}
							{@render row("Theme", "Light or dark chrome.", themeCtl)}
							{@render row("Sidebar", "Show the open tabs above the host list.", sidebarCtl)}
							{@render row("Host row: right side", "Shown dim next to the host's name.", hostSideCtl, "setting-hostRowSide")}
							{@render row("Host row: second line", "A smaller line under the name. Hosts without that field stay one line.", hostSecondCtl, "setting-hostRowSecond")}
						{/snippet}
						{@render group("General", generalRows)}

						<section class="flex flex-col gap-2">
							<div class="flex items-baseline justify-between gap-3 px-1">
								<h3 class="section-label">Background</h3>
								<span class="text-[12px] text-muted-foreground">
									The accent colour follows it.
								</span>
							</div>
							<div class="rounded-xl bg-foreground/[0.035] p-4 ring-1 ring-foreground/[0.04]">
								<ToggleGroup.Root
									type="single"
									bind:value={() => appearance.background, pickBackground}
									aria-label="Background"
									class="grid w-full grid-cols-4 gap-x-3 gap-y-3"
								>
									{#each ARTS as art (art.value)}
										{@render tile(art.value, art.label)}
									{/each}
									{@render tile("custom", "Photo")}
									{@render tile("none", "None")}
								</ToggleGroup.Root>
								{#if appearance.image}
									<Button variant="link" size="xs" class="mt-2 px-0 text-muted-foreground" onclick={() => fileInput?.click()}>
										Choose another photo…
									</Button>
								{/if}
							</div>
							{#if error}<p role="alert" class="px-1 text-xs text-bad">{error}</p>{/if}
						</section>
						{#snippet styleCtl()}
							<Segmented class="w-60" label="Terminal style" options={TERMINAL_LOOKS} value={settings.terminalStyle} onchange={(terminalStyle) => settings.set({ terminalStyle })} />
						{/snippet}
						{#snippet transparencyCtl()}
							<Slider
								type="single"
								aria-label="Terminal transparency"
								class="w-40"
								min={0}
								max={GLASS_MAX}
								step={5}
								value={settings.glassTransparency}
								onValueChange={(glassTransparency) => settings.set({ glassTransparency })}
							/>
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.glassTransparency}%</span>
						{/snippet}
						{#snippet seeThroughCtl()}
							<Switch id="setting-seeThrough" checked={appearance.seeThrough} onCheckedChange={(seeThrough) => appearance.set({ seeThrough })} />
						{/snippet}
						{#snippet transparencyRows()}
							{@render row("Terminal", "Dark always, follow the app, or Glass: the background shows through.", styleCtl)}
							{#if settings.terminalStyle === "glass"}
								{@render row("Terminal transparency", "How much of the background shows through the terminal.", transparencyCtl)}
							{/if}
							{#if canSeeDesktop}
								{@render row("See the desktop", "The desktop shows through the window, blurred, under the background.", seeThroughCtl, "setting-seeThrough")}
							{/if}
						{/snippet}
						{@render group("Transparency", transparencyRows)}
						</div>
					</Tabs.Content>

					<Tabs.Content value="terminal" class="outline-none">
						<div class="flex max-w-2xl flex-col gap-7">
						{#snippet fontCtl()}
							<Slider
								type="single"
								aria-label="Font size"
								class="w-40"
								min={9}
								max={24}
								step={1}
								value={settings.fontSize}
								onValueChange={(fontSize) => settings.set({ fontSize })}
							/>
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.fontSize}px</span>
						{/snippet}
						{#snippet cursorCtl()}
							<Segmented class="w-60" label="Cursor style" options={CURSORS} value={settings.cursorStyle} onchange={(cursorStyle) => settings.set({ cursorStyle })} />
						{/snippet}
						{#snippet blinkCtl()}
							<Switch id="setting-cursorBlink" checked={settings.cursorBlink} onCheckedChange={(cursorBlink) => settings.set({ cursorBlink })} />
						{/snippet}
						{#snippet scrollbackCtl()}
							<Input
								id="terminal-scrollback"
								type="number"
								min="500"
								max="100000"
								step="500"
								class="measured w-28 text-right"
								value={settings.scrollback}
								onchange={setScrollback}
							/>
						{/snippet}
						{#snippet editorCtl()}
							<ComboInput
								id="terminal-editor"
								class="w-48"
								label="Common editors"
								value={settings.editor}
								options={EDITORS}
								onchange={(editor) => settings.set({ editor: editor || "vim" })}
							/>
						{/snippet}
						{#snippet lookRows()}
							{@render row("Font size", undefined, fontCtl)}
							{@render row("Cursor", undefined, cursorCtl)}
							{@render row("Blink cursor", undefined, blinkCtl, "setting-cursorBlink")}
						{/snippet}
						{#snippet autoSaveCtl()}
							<Switch id="setting-autoSave" checked={settings.autoSave} onCheckedChange={(autoSave) => settings.set({ autoSave })} />
						{/snippet}
						{#snippet behaviourRows()}
							{@render row("Scrollback", "Lines kept per terminal, 500 to 100 000.", scrollbackCtl, "terminal-scrollback")}
							{@render row("Remote editor", "Runs on the server when you open a file. Pick one or type your own command.", editorCtl, "terminal-editor")}
							{@render row("Auto save", "Saves a file in the built-in editor a second after you stop typing.", autoSaveCtl, "setting-autoSave")}
						{/snippet}
						{@render group("Text and cursor", lookRows)}
						{@render group("Behaviour", behaviourRows)}
						</div>
					</Tabs.Content>

					<Tabs.Content value="keyboard" class="min-w-0 outline-none">
						<div class="flex min-w-0 flex-col gap-7">
						{#snippet vimListCtl()}
							<Switch id="setting-vimKeys" checked={settings.vimKeys} onCheckedChange={(vimKeys) => settings.set({ vimKeys })} />
						{/snippet}
						{#snippet vimEditorCtl()}
							<Switch id="setting-editorVim" checked={settings.editorVim} onCheckedChange={(editorVim) => settings.set({ editorVim })} />
						{/snippet}
						{#snippet vimRows()}
							{@render row("Vim keys in lists", "j k h l, gg G and Ctrl+D/U in the host list, file tree and palette.", vimListCtl, "setting-vimKeys")}
							{@render row("Vim mode in the editor", ":w saves. Ctrl+O stays vim's jump back.", vimEditorCtl, "setting-editorVim")}
						{/snippet}
						{@render group("Vim", vimRows)}
						<ShortcutsEditor />
						</div>
					</Tabs.Content>

					<Tabs.Content value="about" class="outline-none">
						<div class="flex max-w-2xl flex-col gap-7">
						{#snippet versionCtl()}
							<Button variant="secondary" size="sm" disabled={updater.busy} onclick={() => void updater.checkForUpdates()}>
								Check for updates
							</Button>
						{/snippet}
						{#snippet versionBadge()}
							<VersionBadge />
						{/snippet}
						{#snippet hostsCtl()}
							<span class="measured text-xs text-muted-foreground">~/.ssh/hop.config</span>
						{/snippet}
						{#snippet aboutRows()}
							{@render row("hui", "The desktop sibling of hop.", versionCtl)}
							{@render row("Version", updater.isDev ? "Built from source." : undefined, versionBadge)}
							{@render row("Hosts", "Shared with hop: a host added in one shows up in the other.", hostsCtl)}
						{/snippet}
						{@render group("hui", aboutRows)}
						</div>
					</Tabs.Content>
				</div>
			</div>
		</Tabs.Root>
	</Dialog.Content>
</Dialog.Root>
