<script lang="ts">
	import ImageUpIcon from "@lucide/svelte/icons/image-up";
	import PaletteIcon from "@lucide/svelte/icons/palette";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import KeyboardIcon from "@lucide/svelte/icons/keyboard";
	import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
	import InfoIcon from "@lucide/svelte/icons/info";
	import BotIcon from "@lucide/svelte/icons/bot";
	import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
	import Minimize2Icon from "@lucide/svelte/icons/minimize-2";
	import { untrack, type Snippet } from "svelte";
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
	import { GLASS_MAX, HOST_ROW_FIELDS, IMAGE_POSITIONS, cleanFontName, settings, type CursorStyle, type HostRowField, type HostSort, type ImageFit, type ImagePosition, type SidebarStyle, type TerminalStyle } from "$lib/state/settings.svelte";
	import { terminalImage } from "$lib/state/terminal-image.svelte";
	import { SCHEMES, findScheme } from "$lib/components/terminal/schemes";
	import ShortcutsEditor from "./ShortcutsEditor.svelte";
	import AgentSettings from "./AgentSettings.svelte";
	import { agent } from "$lib/state/agent.svelte";
	import ComboInput from "$lib/components/common/ComboInput.svelte";
	import { appearance } from "$lib/state/appearance.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import { canPickBackdrop, canSeeDesktop, type Art, type Backdrop, type Background } from "$lib/appearance";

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
	const HOST_SORT_OPTIONS: { value: HostSort; label: string }[] = [
		{ value: "manual", label: "Manual" },
		{ value: "recent", label: "Recent" },
		{ value: "alpha", label: "A–Z" },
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
	const BACKDROPS: { value: Backdrop; label: string }[] = [
		{ value: "blur", label: "Blur" },
		{ value: "acrylic", label: "Acrylic" },
		{ value: "clear", label: "Clear" },
	];
	const CURSORS: { value: CursorStyle; label: string }[] = [
		{ value: "block", label: "Block" },
		{ value: "bar", label: "Bar" },
		{ value: "underline", label: "Underline" },
	];
	/** Common coding fonts; the field takes any font installed on this machine. */
	const FONTS = [
		{ value: "Atkinson Hyperlegible Mono", hint: "built in" },
		{ value: "Cascadia Code", hint: "Windows" },
		{ value: "Cascadia Mono", hint: "no ligatures" },
		{ value: "Consolas", hint: "Windows" },
		{ value: "JetBrains Mono" },
		{ value: "Fira Code" },
		{ value: "Iosevka" },
		{ value: "Hack" },
		{ value: "Source Code Pro" },
		{ value: "SF Mono", hint: "macOS" },
		{ value: "Menlo", hint: "macOS" },
	];
	const FITS: { value: ImageFit; label: string }[] = [
		{ value: "cover", label: "Fill" },
		{ value: "contain", label: "Fit" },
		{ value: "stretch", label: "Stretch" },
		{ value: "tile", label: "Tile" },
	];
	const POSITION_LABELS: Record<ImagePosition, string> = {
		center: "Center",
		top: "Top",
		bottom: "Bottom",
		left: "Left",
		right: "Right",
	};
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
	/** Ways to follow a growing file; any other command can still be typed. */
	const FOLLOWERS = [
		{ value: "tail -n 200 -F", hint: "live, survives log rotation" },
		{ value: "less +F", hint: "Ctrl+C to scroll and search, F to follow" },
		{ value: "tail -f", hint: "plain" },
	];
	const SECTIONS = [
		{ value: "appearance", label: "Appearance", hint: "Theme, background and how much of it shows through.", icon: PaletteIcon },
		{ value: "terminal", label: "Terminal", hint: "Font, colours, background image and how the terminal behaves.", icon: SquareTerminalIcon },
		{ value: "files", label: "Files", hint: "Opening, following and editing files on your servers.", icon: FolderOpenIcon },
		{ value: "keyboard", label: "Keyboard", hint: "Shortcuts, the leader chord and vim-style keys.", icon: KeyboardIcon },
		{ value: "agent", label: "Agent", hint: "Let MCP clients such as Claude Code use your hosts, host by host.", icon: BotIcon },
		{ value: "about", label: "About", hint: "Version and updates.", icon: InfoIcon },
	] as const;

	let section = $state<string>("appearance");

	// Opened for one section (palette "Agent: Settings"): go there, once.
	$effect(() => {
		if (!ws.settingsOpen || !agent.settingsSection) return;
		section = agent.settingsSection;
		agent.settingsSection = null;
	});
	// Fresh levels and clients whenever the Agent section shows.
	$effect(() => {
		if (ws.settingsOpen && section === "agent") untrack(() => void agent.load());
	});
	/** Maximised: the whole window, for the shortcut table and keybindings.json. */
	let wide = $state(false);
	const current = $derived(SECTIONS.find((x) => x.value === section) ?? SECTIONS[0]);
	let fileError = $state("");
	let fileInput = $state<HTMLInputElement | null>(null);
	let termImageInput = $state<HTMLInputElement | null>(null);

	function chooseTerminalImage(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = "";
		if (file) void terminalImage.choose(file);
	}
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
			"settings-glass gap-0 overflow-hidden p-0 transition-[width,height,max-width] duration-200 ease-out",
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
						{#snippet hostSortCtl()}
							<Segmented
								class="w-64"
								label="Host order"
								options={HOST_SORT_OPTIONS}
								value={settings.hostSort}
								onchange={(hostSort: HostSort) => settings.set({ hostSort })}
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
							{@render row("Host order", "Manual keeps the order you drag hosts and folders into. Dragging switches to it.", hostSortCtl)}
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
						{#snippet seeThroughCtl()}
							<Switch id="setting-seeThrough" checked={appearance.seeThrough} onCheckedChange={(seeThrough) => appearance.set({ seeThrough })} />
						{/snippet}
						{#snippet backdropCtl()}
							<Segmented class="w-60" label="Desktop blur" options={BACKDROPS} value={appearance.backdrop} onchange={(backdrop: Backdrop) => appearance.set({ backdrop })} />
						{/snippet}
						{#snippet seeThroughAmountCtl()}
							<Slider
								type="single"
								aria-label="Window transparency"
								class="w-40"
								min={0}
								max={100}
								step={5}
								value={appearance.seeThroughAmount}
								onValueChange={(seeThroughAmount) => appearance.set({ seeThroughAmount })}
							/>
							<span class="measured w-9 text-right text-xs text-muted-foreground">{appearance.seeThroughAmount}%</span>
						{/snippet}
						{#snippet transparencyRows()}
							{#if canSeeDesktop}
								{@render row("See the desktop", "The desktop shows through the window, blurred, under the background.", seeThroughCtl, "setting-seeThrough")}
								{#if appearance.seeThrough}
									{@render row("Window transparency", "How much of the desktop shows through the window, its panels and the terminal.", seeThroughAmountCtl)}
									{#if canPickBackdrop}
										{@render row("Desktop", "Blur keeps the desktop's colours, Acrylic is Windows' frosted grey, Clear shows it sharp.", backdropCtl)}
									{/if}
								{/if}
							{/if}
						{/snippet}
						{#if canSeeDesktop}
							{@render group("Transparency", transparencyRows)}
						{/if}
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
						{#snippet fontFamilyCtl()}
							<ComboInput
								id="terminal-font"
								class="w-72"
								label="Common fonts"
								value={settings.fontFamily || "Atkinson Hyperlegible Mono"}
								options={FONTS}
								onchange={(name) => settings.set({ fontFamily: cleanFontName(name) })}
							/>
						{/snippet}
						{#snippet lineHeightCtl()}
							<Slider type="single" aria-label="Line height" class="w-40" min={1} max={2} step={0.05} value={settings.lineHeight} onValueChange={(lineHeight) => settings.set({ lineHeight })} />
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.lineHeight.toFixed(2)}</span>
						{/snippet}
						{#snippet letterSpacingCtl()}
							<Slider type="single" aria-label="Letter spacing" class="w-40" min={0} max={4} step={0.5} value={settings.letterSpacing} onValueChange={(letterSpacing) => settings.set({ letterSpacing })} />
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.letterSpacing}px</span>
						{/snippet}
						{#snippet paddingXCtl()}
							<Slider type="single" aria-label="Side padding" class="w-40" min={0} max={48} step={2} value={settings.paddingX} onValueChange={(paddingX) => settings.set({ paddingX })} />
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.paddingX}px</span>
						{/snippet}
						{#snippet paddingYCtl()}
							<Slider type="single" aria-label="Top and bottom padding" class="w-40" min={0} max={48} step={2} value={settings.paddingY} onValueChange={(paddingY) => settings.set({ paddingY })} />
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.paddingY}px</span>
						{/snippet}
						{#snippet lookRows()}
							{@render row("Font", "Any monospaced font installed on this computer.", fontFamilyCtl, "terminal-font")}
							{@render row("Font size", undefined, fontCtl)}
							{@render row("Line height", "Space between rows, as a multiple of the font size.", lineHeightCtl)}
							{@render row("Letter spacing", undefined, letterSpacingCtl)}
							{@render row("Cursor", undefined, cursorCtl)}
							{@render row("Blink cursor", undefined, blinkCtl, "setting-cursorBlink")}
						{/snippet}
						{#snippet spacingRows()}
							{@render row("Padding left and right", undefined, paddingXCtl)}
							{@render row("Padding top and bottom", undefined, paddingYCtl)}
						{/snippet}
						{#snippet schemeCtl()}
							<Select.Root type="single" value={settings.colorScheme} onValueChange={(colorScheme) => settings.set({ colorScheme })}>
								<Select.Trigger id="terminal-scheme" size="sm" class="w-48">{findScheme(settings.colorScheme)?.label ?? "hui"}</Select.Trigger>
								<Select.Content>
									<Select.Item value="hui" label="hui">hui</Select.Item>
									{#each SCHEMES as sc (sc.id)}
										<Select.Item value={sc.id} label={sc.label}>
											<span class="flex items-center gap-2">
												<span class="flex overflow-hidden rounded-sm ring-1 ring-foreground/10" aria-hidden="true">
													{#each [sc.colors.background, sc.colors.red, sc.colors.green, sc.colors.blue, sc.colors.foreground] as c (c)}
														<span class="size-2.5" style:background={c}></span>
													{/each}
												</span>
												{sc.label}
											</span>
										</Select.Item>
									{/each}
								</Select.Content>
							</Select.Root>
						{/snippet}
						{#snippet imageCtl()}
							<input bind:this={termImageInput} type="file" accept="image/png,image/jpeg,image/webp" class="hidden" onchange={chooseTerminalImage} />
							{#if terminalImage.image}
								<span class="h-8 w-12 rounded-md bg-cover bg-center ring-1 ring-foreground/10" style:background-image='url("{terminalImage.image}")' aria-hidden="true"></span>
								<Button variant="ghost" size="sm" onclick={() => terminalImage.clear()}>Remove</Button>
							{/if}
							<Button variant="secondary" size="sm" onclick={() => termImageInput?.click()}>{terminalImage.image ? "Change…" : "Choose…"}</Button>
						{/snippet}
						{#snippet imageOpacityCtl()}
							<Slider type="single" aria-label="Image opacity" class="w-40" min={5} max={100} step={5} value={settings.imageOpacity} onValueChange={(imageOpacity) => settings.set({ imageOpacity })} />
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.imageOpacity}%</span>
						{/snippet}
						{#snippet imageFitCtl()}
							<Segmented class="w-64" label="Image fit" options={FITS} value={settings.imageFit} onchange={(imageFit: ImageFit) => settings.set({ imageFit })} />
						{/snippet}
						{#snippet imagePositionCtl()}
							<Select.Root type="single" value={settings.imagePosition} onValueChange={(v) => settings.set({ imagePosition: v as ImagePosition })}>
								<Select.Trigger id="terminal-image-position" size="sm" class="w-32">{POSITION_LABELS[settings.imagePosition]}</Select.Trigger>
								<Select.Content>
									{#each IMAGE_POSITIONS as pos (pos)}
										<Select.Item value={pos} label={POSITION_LABELS[pos]}>{POSITION_LABELS[pos]}</Select.Item>
									{/each}
								</Select.Content>
							</Select.Root>
						{/snippet}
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
						{#snippet colorRows()}
							{@render row("Style", "Dark always, follow the app, or Glass: the window's background shows through.", styleCtl)}
							{#if settings.terminalStyle === "glass"}
								{@render row("Glass transparency", "How much of the background shows through the terminal.", transparencyCtl)}
							{/if}
							{@render row("Colour scheme", "hui follows the style above. A scheme brings its own colours and background, unless the style is Glass.", schemeCtl, "terminal-scheme")}
							{@render row("Background image", "Shown behind the text, over the terminal's background.", imageCtl)}
							{#if terminalImage.image}
								{@render row("Image opacity", undefined, imageOpacityCtl)}
								{@render row("Image fit", undefined, imageFitCtl)}
								{@render row("Image position", "Where the image sits when it does not fill the terminal.", imagePositionCtl, "terminal-image-position")}
							{/if}
						{/snippet}
						{#snippet copyOnSelectCtl()}
							<Switch id="setting-copyOnSelect" checked={settings.copyOnSelect} onCheckedChange={(copyOnSelect) => settings.set({ copyOnSelect })} />
						{/snippet}
						{#snippet hideMouseCtl()}
							<Switch id="setting-hideMouse" checked={settings.hideMouseWhileTyping} onCheckedChange={(hideMouseWhileTyping) => settings.set({ hideMouseWhileTyping })} />
						{/snippet}
						{#snippet pasteProtectionCtl()}
							<Switch id="setting-pasteProtection" checked={settings.pasteProtection} onCheckedChange={(pasteProtection) => settings.set({ pasteProtection })} />
						{/snippet}
						{#snippet scrollSpeedCtl()}
							<Slider type="single" aria-label="Scroll speed" class="w-40" min={0.25} max={5} step={0.25} value={settings.scrollSpeed} onValueChange={(scrollSpeed) => settings.set({ scrollSpeed })} />
							<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.scrollSpeed}×</span>
						{/snippet}
						{#snippet behaviourRows()}
							{@render row("Copy on select", "Selecting text copies it, no Ctrl+C needed.", copyOnSelectCtl, "setting-copyOnSelect")}
							{@render row("Hide mouse while typing", "The pointer comes back when you move the mouse.", hideMouseCtl, "setting-hideMouse")}
							{@render row("Ask before pasting several lines", "Only when the shell would run each line on its own (no bracketed paste).", pasteProtectionCtl, "setting-pasteProtection")}
							{@render row("Scroll speed", undefined, scrollSpeedCtl)}
							{@render row("Scrollback", "Lines kept per terminal, 500 to 100 000.", scrollbackCtl, "terminal-scrollback")}
						{/snippet}
						{@render group("Text and cursor", lookRows)}
						{@render group("Colours and background", colorRows)}
						{#if terminalImage.error}<p role="alert" class="-mt-5 px-1 text-xs text-bad">{terminalImage.error}</p>{/if}
						{@render group("Spacing", spacingRows)}
						{@render group("Behaviour", behaviourRows)}
						</div>
					</Tabs.Content>

					<Tabs.Content value="files" class="outline-none">
						<div class="flex flex-col gap-7">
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
						{#snippet followCtl()}
							<ComboInput
								id="terminal-follow"
								class="w-48"
								label="Common follow commands"
								value={settings.followCommand}
								options={FOLLOWERS}
								onchange={(followCommand) => settings.set({ followCommand: followCommand || "tail -n 200 -F" })}
							/>
						{/snippet}
						{#snippet autoSaveCtl()}
							<Switch id="setting-autoSave" checked={settings.autoSave} onCheckedChange={(autoSave) => settings.set({ autoSave })} />
						{/snippet}
						{#snippet serverRows()}
							{@render row("Remote editor", "Runs on the server when you open a file there. Pick one or type your own command.", editorCtl, "terminal-editor")}
							{@render row("Follow command", "Runs on the server when you follow a file, e.g. a log. The path is added at the end.", followCtl, "terminal-follow")}
						{/snippet}
						{#snippet editorRows()}
							{@render row("Auto save", "Saves a file a second after you stop typing.", autoSaveCtl, "setting-autoSave")}
						{/snippet}
						{@render group("On the server", serverRows)}
						{@render group("Built-in editor", editorRows)}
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

					<Tabs.Content value="agent" class="outline-none">
						<AgentSettings {row} {group} />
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
