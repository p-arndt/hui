<script lang="ts">
	import PaletteIcon from "@lucide/svelte/icons/palette";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import KeyboardIcon from "@lucide/svelte/icons/keyboard";
	import InfoIcon from "@lucide/svelte/icons/info";
	import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
	import PanelLeftIcon from "@lucide/svelte/icons/panel-left";
	import ServerIcon from "@lucide/svelte/icons/server";
	import SearchIcon from "@lucide/svelte/icons/search";
	import FileJsonIcon from "@lucide/svelte/icons/file-json";
	import Maximize2Icon from "@lucide/svelte/icons/maximize-2";
	import Minimize2Icon from "@lucide/svelte/icons/minimize-2";
	import * as Dialog from "$lib/components/ui/dialog";
	import * as Tabs from "$lib/components/ui/tabs";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Slider } from "$lib/components/ui/slider";
	import { Switch } from "$lib/components/ui/switch";
	import BackgroundPicker from "./BackgroundPicker.svelte";
	import VersionBadge from "./VersionBadge.svelte";
	import Glide from "$lib/components/common/Glide.svelte";
	import FontInput from "./FontInput.svelte";
	import SchemePicker from "./SchemePicker.svelte";
	import SettingRow from "./SettingRow.svelte";
	import SettingsJsonEditor from "./SettingsJsonEditor.svelte";
	import Segmented from "$lib/components/common/Segmented.svelte";
	import * as Select from "$lib/components/ui/select";
	import { ws } from "$lib/state/workspace.svelte";
	import { GLASS_MAX, IMAGE_POSITIONS, HOST_ROW_FIELDS, settings, type HostRowField, type ImagePosition, type ImageFit, type OpenWith, type HostSort, type SidebarStyle, type TerminalStyle, type CursorStyle } from "$lib/state/settings.svelte";
	import { settingsFile } from "$lib/state/settings-file.svelte";
	import { fonts } from "$lib/state/fonts.svelte";
	import { terminalImage } from "$lib/state/terminal-image.svelte";
	import { keys } from "$lib/keys.svelte";
	import { formatCombo } from "$lib/combo";
	import { readImage } from "$lib/image-file";
	import { PICKER_ID } from "$lib/keybindings-file";
	import { loginStart } from "$lib/state/login-start.svelte";
	import ShortcutsEditor from "./ShortcutsEditor.svelte";
	import ComboInput from "$lib/components/common/ComboInput.svelte";
	import { appearance } from "$lib/state/appearance.svelte";
	import { updater } from "$lib/state/updater.svelte";
	import { whatsNew } from "$lib/state/whats-new.svelte";
	import type { Backdrop } from "$lib/appearance";
	import { seasonChoices, type SeasonalStyle, type SeasonChoice } from "$lib/season";
	import {
		BACKDROPS,
		SEASON_LABELS,
		SEASONALS,
		CURSORS,
		EDITORS,
		FITS,
		FOLLOWERS,
		HOST_ROW_LABELS,
		HOST_SORT_OPTIONS,
		OPEN_WITH_OPTIONS,
		POSITION_LABELS,
		SECTIONS,
		SIDEBARS,
		TERMINAL_LOOKS,
		TERMINAL_TABS,
		THEMES,
		isVisible,
		matches,
		rowsIn,
		shownFor,
		type SectionId,
		type SettingDef,
		type TerminalTab,
	} from "./catalog";

	const ICONS = {
		general: SlidersHorizontalIcon,
		appearance: PaletteIcon,
		sidebar: PanelLeftIcon,
		terminal: SquareTerminalIcon,
		server: ServerIcon,
		keyboard: KeyboardIcon,
		about: InfoIcon,
	} as const;

	/** Longest side of the window photo in px: sharp across a 4K screen. */
	const PHOTO_MAX_SIDE = 3840;

	let section = $state<SectionId>("general");
	let terminalTab = $state<TerminalTab>("colours");
	/** Three rows at the usual sizes, so the settings get the room; more only when large text or padding would leave less than two. */
	const previewHeight = $derived(Math.min(140, Math.max(72, Math.ceil(2 * settings.paddingY + 2 * 1.35 * settings.fontSize * settings.lineHeight))));
	let scroller = $state<HTMLElement | null>(null);
	/** The search field's text. While it holds any, the content lists matches from every page. */
	let query = $state("");
	const needle = $derived(query.trim().toLowerCase());
	const searching = $derived(needle !== "");
	/** settings.json in the editor instead of a page, like VS Code's "Open Settings (JSON)". */
	let json = $state(false);
	const fileTrouble = $derived(Boolean(settingsFile.error || settingsFile.problems.length));
	/** Maximised: the whole window, for the shortcut table and the JSON editors. */
	let wide = $state(false);
	const current = $derived(SECTIONS.find((x) => x.value === section) ?? SECTIONS[0]);
	let fileError = $state("");
	let fileInput = $state<HTMLInputElement | null>(null);
	let termImageInput = $state<HTMLInputElement | null>(null);
	const error = $derived(fileError || appearance.error);

	/** Every matching setting, grouped by page in page order. A hidden one (SET-10) stands for the setting it needs. */
	const results = $derived.by(() => {
		if (!searching) return [];
		return SECTIONS.flatMap((s) => {
			const rows: SettingDef[] = [];
			for (const r of rowsIn(s.value)) {
				if (!matches(r, needle)) continue;
				const shown = shownFor(r);
				if (shown && !rows.includes(shown)) rows.push(shown);
			}
			return rows.length ? [{ section: s, rows }] : [];
		});
	});
	const resultCount = $derived(results.reduce((n, g) => n + g.rows.length, 0));

	/** The visible rows of a page or one of its tabs, under their group headings; a group with no visible row is left out. */
	function groupsOf(s: SectionId, tab?: TerminalTab): { title: string; rows: SettingDef[] }[] {
		const out: { title: string; rows: SettingDef[] }[] = [];
		for (const r of rowsIn(s)) {
			if (r.tab !== tab || !isVisible(r)) continue;
			let g = out.find((x) => x.title === r.group);
			if (!g) {
				g = { title: r.group, rows: [] };
				out.push(g);
			}
			g.rows.push(r);
		}
		return out;
	}

	function pick(id: SectionId) {
		query = "";
		json = false;
		section = id;
	}

	/** Recording happens in the shortcut table, which knows every other binding. */
	let recordId = $state<string | null>(null);
	function recordPicker() {
		pick("keyboard");
		recordId = PICKER_ID;
	}

	/** Escape clears a search; it must not close the dialog while there is one. */
	function onSearchKey(e: KeyboardEvent) {
		if (e.key === "Escape" && query) {
			e.preventDefault();
			e.stopPropagation();
			query = "";
		}
	}

	function chooseTerminalImage(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = "";
		if (file) void terminalImage.choose(file);
	}

	async function chooseImage(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = "";
		if (!file) return;
		try {
			const image = await readImage(file, PHOTO_MAX_SIDE);
			fileError = "";
			appearance.set({ image, background: "custom" });
		} catch (e) {
			fileError = (e as Error).message;
		}
	}

	/** The preview does not scroll with the rows, but the wheel over it still moves them. */
	function scrollRows(e: WheelEvent) {
		if (e.ctrlKey) return;
		scroller?.scrollBy({ top: e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY });
	}

	function setScrollback(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const n = Math.round(Number(input.value));
		if (Number.isFinite(n)) settings.set({ scrollback: Math.min(100000, Math.max(500, n)) });
		input.value = String(settings.scrollback);
	}
</script>

<!-- The control of each setting, by its id in catalog.ts. -->
{#snippet controlFor(id: string)}
	{#if id === "theme"}
		<Segmented class="w-64" label="Theme" options={THEMES} value={settings.theme} onchange={(theme) => settings.set({ theme })} />
	{:else if id === "vimMode"}
		<Switch id="setting-vimMode" checked={settings.vimMode} onCheckedChange={(vimMode) => settings.set({ vimMode })} />
	{:else if id === "autoSave"}
		<Switch id="setting-autoSave" checked={settings.autoSave} onCheckedChange={(autoSave) => settings.set({ autoSave })} />
	{:else if id === "wrapLogs"}
		<Switch id="setting-wrapLogs" checked={settings.wrapLogs} onCheckedChange={(wrapLogs) => settings.set({ wrapLogs })} />
	{:else if id === "openWith"}
		<Segmented
			class="w-48"
			label="Open hosts with"
			options={OPEN_WITH_OPTIONS}
			value={settings.openWith}
			onchange={(openWith: OpenWith) => settings.set({ openWith })}
		/>
	{:else if id === "autoReconnect"}
		<Switch id="setting-autoReconnect" checked={settings.autoReconnect} onCheckedChange={(autoReconnect) => settings.set({ autoReconnect })} />
	{:else if id === "serverPulse"}
		<Switch id="setting-serverPulse" checked={settings.serverPulse} onCheckedChange={(serverPulse) => settings.set({ serverPulse })} />
	{:else if id === "pickerShortcut"}
		<Button id="setting-pickerShortcut" variant="secondary" size="sm" onclick={recordPicker}>
			{keys.keysOf(PICKER_ID).map(formatCombo).join(", ") || "Set shortcut…"}
		</Button>
	{:else if id === "restoreTabs"}
		<Switch id="setting-restoreTabs" checked={settings.restoreTabs} onCheckedChange={(restoreTabs) => settings.set({ restoreTabs })} />
	{:else if id === "showWhatsNew"}
		<Switch id="setting-showWhatsNew" checked={settings.showWhatsNew} onCheckedChange={(showWhatsNew) => settings.set({ showWhatsNew })} />
	{:else if id === "keepRunning"}
		<Switch id="setting-keepRunning" checked={settings.keepRunning} onCheckedChange={(keepRunning) => settings.set({ keepRunning })} />
	{:else if id === "startAtLogin"}
		<Switch id="setting-startAtLogin" bind:checked={() => loginStart.on, (on) => void loginStart.set(on)} />
	{:else if id === "background" && searching}
		<!-- Two dozen drawn scenes take longer to build than a letter takes to type. -->
		<Button variant="secondary" size="sm" onclick={() => pick("appearance")}>Choose…</Button>
	{:else if id === "background"}
		<BackgroundPicker onphoto={() => fileInput?.click()} />
	{:else if id === "seeThrough"}
		<Switch id="setting-seeThrough" checked={appearance.seeThrough} onCheckedChange={(seeThrough) => appearance.set({ seeThrough })} />
	{:else if id === "seeThroughAmount"}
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
	{:else if id === "backdrop"}
		<Segmented class="w-60" label="Desktop blur" options={BACKDROPS} value={appearance.backdrop} onchange={(backdrop: Backdrop) => appearance.set({ backdrop })} />
	{:else if id === "seasonal"}
		<Segmented class="w-60" label="Seasonal touches" options={SEASONALS} value={settings.seasonal} onchange={(seasonal: SeasonalStyle) => settings.set({ seasonal })} />
	{:else if id === "season"}
		<Select.Root type="single" value={settings.season} onValueChange={(v) => settings.set({ season: v as SeasonChoice })}>
			<Select.Trigger id="setting-season" size="sm" class="w-32">{SEASON_LABELS[settings.season]}</Select.Trigger>
			<Select.Content>
				{#each seasonChoices as s (s)}
					<Select.Item value={s} label={SEASON_LABELS[s]}>{SEASON_LABELS[s]}</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	{:else if id === "sidebarStyle"}
		<Segmented
			class="w-64"
			label="Sidebar style"
			options={SIDEBARS}
			value={settings.sidebarStyle}
			onchange={(sidebarStyle: SidebarStyle) => settings.set({ sidebarStyle })}
		/>
	{:else if id === "hostSort"}
		<Segmented class="w-64" label="Host order" options={HOST_SORT_OPTIONS} value={settings.hostSort} onchange={(hostSort: HostSort) => settings.set({ hostSort })} />
	{:else if id === "hostRowSide"}
		<Select.Root type="single" value={settings.hostRowSide} onValueChange={(v) => settings.set({ hostRowSide: v as HostRowField })}>
			<Select.Trigger id="setting-hostRowSide" size="sm" class="w-48">{HOST_ROW_LABELS[settings.hostRowSide]}</Select.Trigger>
			<Select.Content>
				{#each HOST_ROW_FIELDS as f (f)}
					<Select.Item value={f} label={HOST_ROW_LABELS[f]}>{HOST_ROW_LABELS[f]}</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	{:else if id === "hostRowSecond"}
		<Select.Root type="single" value={settings.hostRowSecond} onValueChange={(v) => settings.set({ hostRowSecond: v as HostRowField })}>
			<Select.Trigger id="setting-hostRowSecond" size="sm" class="w-48">{HOST_ROW_LABELS[settings.hostRowSecond]}</Select.Trigger>
			<Select.Content>
				{#each HOST_ROW_FIELDS as f (f)}
					<Select.Item value={f} label={HOST_ROW_LABELS[f]}>{HOST_ROW_LABELS[f]}</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	{:else if id === "fontFamily"}
		<FontInput />
	{:else if id === "fontSize"}
		<Slider type="single" aria-label="Font size" class="w-40" min={9} max={24} step={1} value={settings.fontSize} onValueChange={(fontSize) => settings.set({ fontSize })} />
		<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.fontSize}px</span>
	{:else if id === "lineHeight"}
		<Slider type="single" aria-label="Line height" class="w-40" min={1} max={2} step={0.05} value={settings.lineHeight} onValueChange={(lineHeight) => settings.set({ lineHeight })} />
		<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.lineHeight.toFixed(2)}</span>
	{:else if id === "letterSpacing"}
		<Slider type="single" aria-label="Letter spacing" class="w-40" min={0} max={4} step={0.5} value={settings.letterSpacing} onValueChange={(letterSpacing) => settings.set({ letterSpacing })} />
		<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.letterSpacing}px</span>
	{:else if id === "cursorStyle"}
		<Segmented class="w-60" label="Cursor shape" options={CURSORS} value={settings.cursorStyle} onchange={(cursorStyle: CursorStyle) => settings.set({ cursorStyle })} />
	{:else if id === "cursorBlink"}
		<Switch id="setting-cursorBlink" checked={settings.cursorBlink} onCheckedChange={(cursorBlink) => settings.set({ cursorBlink })} />
	{:else if id === "terminalStyle"}
		<Segmented class="w-60" label="Terminal style" options={TERMINAL_LOOKS} value={settings.terminalStyle} onchange={(terminalStyle: TerminalStyle) => settings.set({ terminalStyle })} />
	{:else if id === "glassTransparency"}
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
	{:else if id === "colorScheme" && searching}
		<Button
			variant="secondary"
			size="sm"
			onclick={() => {
				pick("terminal");
				terminalTab = "colours";
			}}>Choose…</Button
		>
	{:else if id === "colorScheme"}
		<SchemePicker />
	{:else if id === "paddingX"}
		<Slider type="single" aria-label="Side padding" class="w-40" min={0} max={48} step={2} value={settings.paddingX} onValueChange={(paddingX) => settings.set({ paddingX })} />
		<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.paddingX}px</span>
	{:else if id === "paddingY"}
		<Slider type="single" aria-label="Top and bottom padding" class="w-40" min={0} max={48} step={2} value={settings.paddingY} onValueChange={(paddingY) => settings.set({ paddingY })} />
		<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.paddingY}px</span>
	{:else if id === "terminalImage"}
		{#if terminalImage.image}
			<span class="h-8 w-12 rounded-md bg-cover bg-center ring-1 ring-foreground/10" style:background-image='url("{terminalImage.image}")' aria-hidden="true"></span>
			<Button variant="ghost" size="sm" onclick={() => terminalImage.clear()}>Remove</Button>
		{/if}
		<Button variant="secondary" size="sm" onclick={() => termImageInput?.click()}>{terminalImage.image ? "Change…" : "Choose…"}</Button>
	{:else if id === "imageOpacity"}
		<Slider type="single" aria-label="Image opacity" class="w-40" min={5} max={100} step={5} value={settings.imageOpacity} onValueChange={(imageOpacity) => settings.set({ imageOpacity })} />
		<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.imageOpacity}%</span>
	{:else if id === "imageFit"}
		<Segmented class="w-64" label="Image fit" options={FITS} value={settings.imageFit} onchange={(imageFit: ImageFit) => settings.set({ imageFit })} />
	{:else if id === "imagePosition"}
		<Select.Root type="single" value={settings.imagePosition} onValueChange={(v) => settings.set({ imagePosition: v as ImagePosition })}>
			<Select.Trigger id="terminal-image-position" size="sm" class="w-32">{POSITION_LABELS[settings.imagePosition]}</Select.Trigger>
			<Select.Content>
				{#each IMAGE_POSITIONS as pos (pos)}
					<Select.Item value={pos} label={POSITION_LABELS[pos]}>{POSITION_LABELS[pos]}</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	{:else if id === "copyOnSelect"}
		<Switch id="setting-copyOnSelect" checked={settings.copyOnSelect} onCheckedChange={(copyOnSelect) => settings.set({ copyOnSelect })} />
	{:else if id === "hideMouseWhileTyping"}
		<Switch id="setting-hideMouse" checked={settings.hideMouseWhileTyping} onCheckedChange={(hideMouseWhileTyping) => settings.set({ hideMouseWhileTyping })} />
	{:else if id === "pasteProtection"}
		<Switch id="setting-pasteProtection" checked={settings.pasteProtection} onCheckedChange={(pasteProtection) => settings.set({ pasteProtection })} />
	{:else if id === "scrollSpeed"}
		<Slider type="single" aria-label="Scroll speed" class="w-40" min={0.25} max={5} step={0.25} value={settings.scrollSpeed} onValueChange={(scrollSpeed) => settings.set({ scrollSpeed })} />
		<span class="measured w-9 text-right text-xs text-muted-foreground">{settings.scrollSpeed}×</span>
	{:else if id === "scrollback"}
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
	{:else if id === "editor"}
		<ComboInput id="terminal-editor" class="w-48" label="Common editors" value={settings.editor} options={EDITORS} onchange={(editor) => settings.set({ editor: editor || "vim" })} />
	{:else if id === "followCommand"}
		<ComboInput
			id="terminal-follow"
			class="w-48"
			label="Common follow commands"
			value={settings.followCommand}
			options={FOLLOWERS}
			onchange={(followCommand) => settings.set({ followCommand: followCommand || "tail -n 200 -F" })}
		/>
	{/if}
{/snippet}

<!-- What sits under a setting's row: the errors of the background pickers, the photo's own button, and a font that cannot be used. -->
{#snippet footerFor(id: string)}
	{#if id === "background"}
		{#if appearance.image}
			<Button variant="link" size="xs" class="mt-2 px-0 text-muted-foreground" onclick={() => fileInput?.click()}>Choose another photo…</Button>
		{/if}
		{#if error}<p role="alert" class="mt-2 text-xs text-bad">{error}</p>{/if}
	{:else if id === "terminalImage" && terminalImage.error}
		<p role="alert" class="mt-2 text-xs text-bad">{terminalImage.error}</p>
	{:else if id === "fontFamily"}
		{@const trouble = fonts.trouble(settings.fontFamily)}
		{#if trouble}
			<p role="alert" class="mt-2 text-xs text-bad">
				{#if trouble.needsRestart}
					hui cannot use {settings.fontFamily} yet. If you just installed it, quit hui and start it again.
				{:else}
					{settings.fontFamily} is not installed under this name, so the terminal uses its standard font.
				{/if}
			</p>
			{#if trouble.meant}
				{@const meant = trouble.meant}
				<Button variant="link" size="xs" class="mt-1 self-start px-0" onclick={() => settings.set({ fontFamily: meant })}>Use {meant}</Button>
			{/if}
		{/if}
	{/if}
{/snippet}

{#snippet rowView(r: SettingDef)}
	<SettingRow title={r.title} hint={r.hint} forId={r.forId} stacked={r.stacked && !searching} modified={r.isModified()} onreset={r.reset}>
		{#snippet control()}{@render controlFor(r.id)}{/snippet}
		{#snippet footer()}{@render footerFor(r.id)}{/snippet}
	</SettingRow>
{/snippet}

{#snippet pageRows(s: SectionId, tab?: TerminalTab)}
	{#each groupsOf(s, tab) as g (g.title)}
		<section class="flex flex-col gap-2">
			<h3 class="text-[15px] leading-none font-semibold tracking-[-0.01em] text-foreground">{g.title}</h3>
			<div>
				{#each g.rows as r (r.id)}{@render rowView(r)}{/each}
			</div>
		</section>
	{/each}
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
		<input bind:this={termImageInput} class="hidden" type="file" accept="image/png,image/jpeg,image/webp" onchange={chooseTerminalImage} />
		<Tabs.Root value={section} onValueChange={(v) => pick(v as SectionId)} orientation="vertical" class="min-h-0 flex-1 gap-0">
			<!-- Navigation -->
			<nav class="flex w-52 shrink-0 flex-col gap-4 p-4">
				<div class="flex items-center gap-2 pl-3">
					<Dialog.Title class="flex-1 text-[15px] font-semibold text-foreground">Settings</Dialog.Title>
					<button
						type="button"
						class={[
							"relative grid size-7 place-items-center rounded-md text-muted-foreground transition-colors duration-(--dur-micro) hover:bg-foreground/5 hover:text-foreground",
							json && "bg-foreground/8 text-foreground",
						]}
						aria-label="Edit settings.json"
						aria-pressed={json}
						title={fileTrouble ? "settings.json has problems" : "Edit settings.json"}
						onclick={() => {
							query = "";
							json = !json;
						}}
					>
						<FileJsonIcon class="size-4" />
						{#if fileTrouble}<span class="absolute top-1 right-1 size-1.5 rounded-full bg-bad" aria-hidden="true"></span>{/if}
					</button>
				</div>
				<div class="relative">
					<SearchIcon class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
					<Input
						type="search"
						placeholder="Search"
						aria-label="Search settings"
						class="h-8 pl-8 text-[13px]"
						value={query}
						oninput={(e) => (query = e.currentTarget.value)}
						onkeydown={onSearchKey}
					/>
				</div>
				<Tabs.List variant="line" class="relative w-full items-stretch gap-0.5 p-0">
					<Glide index={SECTIONS.indexOf(current)} />
					{#each SECTIONS as s (s.value)}
						{@const Icon = ICONS[s.value]}
						<Tabs.Trigger
							value={s.value}
							onclick={() => {
								query = "";
								json = false;
							}}
							class="h-9 flex-none justify-start gap-2.5 rounded-[10px] px-3 text-[13.5px] font-medium text-foreground/70 transition-colors duration-(--dur-micro) after:hidden hover:text-foreground data-active:border-transparent data-active:bg-transparent! data-active:text-foreground"
						>
							<Icon class="size-4 opacity-80" />
							{s.label}
						</Tabs.Trigger>
					{/each}
				</Tabs.List>
			</nav>

			<!-- Content: fixed height, so switching sections does not resize the dialog. -->
			<div class="flex min-h-0 min-w-0 flex-1 flex-col">
				<header class="flex shrink-0 items-start gap-3 pt-7 pr-24 pb-7 pl-8">
					<div class="min-w-0 flex-1">
						<h2 class="text-[22px] leading-tight font-semibold tracking-[-0.02em] text-foreground">{searching ? "Search" : json ? "settings.json" : current.label}</h2>
						<Dialog.Description class="mt-1 text-[13px] text-muted-foreground">
							{#if searching}
								{resultCount} {resultCount === 1 ? "setting matches" : "settings match"} “{query.trim()}”. Changes apply right away.
							{:else if json}
								Only what differs from the defaults. Ctrl+S saves and applies; edits made elsewhere apply too. Comments are dropped the next time a setting is changed in this dialog.
							{:else}
								{current.hint} Changes apply right away.
							{/if}
						</Dialog.Description>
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

				{#if section === "terminal" && !searching && !json}
					<!-- Above the scrolling rows, so the preview stays in sight while its settings change. -->
					<div class="shrink-0 px-8 pb-6" onwheel={scrollRows}>
						<div class="flex max-w-2xl flex-col gap-3">
							<Segmented
								label="Terminal settings"
								options={TERMINAL_TABS}
								value={terminalTab}
								onchange={(tab: TerminalTab) => {
									terminalTab = tab;
									scroller?.scrollTo({ top: 0 });
								}}
							/>
							{#if terminalTab !== "behaviour"}
								<!-- Its height is held while xterm loads, so the rows below do not move. -->
								<div style:height="{previewHeight}px">
									{#await import("./TerminalPreview.svelte") then { default: TerminalPreview }}<TerminalPreview />{/await}
								</div>
							{/if}
						</div>
					</div>
				{/if}

				<div bind:this={scroller} class="min-h-0 flex-1 overflow-y-auto px-8 pb-8">
					{#if searching}
						<div class="flex max-w-2xl flex-col gap-9">
							{#each results as hit (hit.section.value)}
								<section class="flex flex-col gap-2">
									<h3 class="text-[15px] leading-none font-semibold tracking-[-0.01em] text-foreground">{hit.section.label}</h3>
									<div>
										{#each hit.rows as r (r.id)}{@render rowView(r)}{/each}
									</div>
								</section>
							{:else}
								<div class="flex flex-col items-start gap-3 pt-6 text-[13px] text-muted-foreground">
									<p>No setting matches “{query.trim()}”.</p>
									<Button variant="secondary" size="sm" onclick={() => (query = "")}>Clear search</Button>
								</div>
							{/each}
						</div>
					{:else if json}
						<div class="flex h-full min-w-0 flex-col gap-3"><SettingsJsonEditor /></div>
					{:else}
						<!-- Only the open page is built. The others would be too, hidden: thousands of nodes that a
						     search tears down on its first letter and builds again when it is cleared. -->
						<Tabs.Content value="general" class="outline-none">
							{#if section === "general"}
								<div class="flex max-w-2xl flex-col gap-9">{@render pageRows("general")}</div>
							{/if}
						</Tabs.Content>

						<Tabs.Content value="appearance" class="outline-none">
							{#if section === "appearance"}
								<div class="flex max-w-2xl flex-col gap-9">
									{@render pageRows("appearance")}
								</div>
							{/if}
						</Tabs.Content>

						<Tabs.Content value="sidebar" class="outline-none">
							{#if section === "sidebar"}
								<div class="flex max-w-2xl flex-col gap-9">{@render pageRows("sidebar")}</div>
							{/if}
						</Tabs.Content>

						<Tabs.Content value="terminal" class="outline-none">
							{#if section === "terminal"}
								<div class="flex max-w-2xl flex-col gap-9">{@render pageRows("terminal", terminalTab)}</div>
							{/if}
						</Tabs.Content>

						<Tabs.Content value="server" class="outline-none">
							{#if section === "server"}
								<div class="flex max-w-2xl flex-col gap-9">{@render pageRows("server")}</div>
							{/if}
						</Tabs.Content>

						<Tabs.Content value="keyboard" class="min-w-0 outline-none">
							{#if section === "keyboard"}
								<div class="flex min-w-0 flex-col gap-9">
									<ShortcutsEditor bind:recordId />
								</div>
							{/if}
						</Tabs.Content>

						<Tabs.Content value="about" class="outline-none">
							{#if section === "about"}
								<div class="flex min-w-0 max-w-2xl flex-col gap-9">
									<section class="flex flex-col gap-2">
										<div>
											<SettingRow title="hui" hint="The desktop sibling of hop.">
												{#snippet control()}
													<Button variant="secondary" size="sm" disabled={updater.busy} onclick={() => void updater.checkForUpdates()}>
														Check for updates
													</Button>
												{/snippet}
											</SettingRow>
											<SettingRow title="Version" hint={updater.isDev ? "Built from source." : undefined}>
												{#snippet control()}<VersionBadge />{/snippet}
											</SettingRow>
											<SettingRow title="What's new" hint="What changed in this version and the ones before it.">
												{#snippet control()}
													<Button variant="secondary" size="sm" onclick={() => (whatsNew.open = true)}>Show changes</Button>
												{/snippet}
											</SettingRow>
											{#each rowsIn("about") as r (r.id)}{@render rowView(r)}{/each}
											<SettingRow title="Hosts" hint="Shared with hop: a host added in one shows up in the other.">
												{#snippet control()}<span class="measured text-xs text-muted-foreground">~/.ssh/hop.config</span>{/snippet}
											</SettingRow>
										</div>
									</section>
								</div>
							{/if}
						</Tabs.Content>
					{/if}
				</div>
			</div>
		</Tabs.Root>
	</Dialog.Content>
</Dialog.Root>
