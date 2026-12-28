// The settings dialog as data: which section and group each setting sits in, its words, when it
// applies, and how it is reset. The controls themselves live in SettingsDialog.svelte, keyed by id.
import { settings, settingsDefaults, type HostRowField, type ImagePosition, type ImageFit, type CursorStyle, type HostSort, type OpenWith, type Settings, type SidebarStyle, type TerminalStyle } from "$lib/state/settings.svelte";
import { appearance } from "$lib/state/appearance.svelte";
import { terminalImage } from "$lib/state/terminal-image.svelte";
import { PICKER_ID } from "$lib/keybindings-file";
import { loginStart } from "$lib/state/login-start.svelte";
import { canPickBackdrop, canSeeDesktop, defaults as appearanceDefaults, type Appearance, type Art, type Backdrop } from "$lib/appearance";
import type { SeasonalStyle, SeasonChoice } from "$lib/season";

export type SectionId = "general" | "appearance" | "sidebar" | "terminal" | "server" | "keyboard" | "about";

export const SECTIONS: { value: SectionId; label: string; hint: string; }[] = [
	{ value: "general", label: "General", hint: "Theme, editing and how hosts open." },
	{ value: "appearance", label: "Appearance", hint: "The window background and how much of the desktop shows through." },
	{ value: "sidebar", label: "Sidebar", hint: "The host list: its style, its order and what each row shows." },
	{ value: "terminal", label: "Terminal", hint: "Font, colours, background image and how the terminal behaves." },
	{ value: "server", label: "Server", hint: "What hui runs on the server." },
	{ value: "keyboard", label: "Keyboard", hint: "Shortcuts and the leader chord." },
	{ value: "about", label: "About", hint: "Version, updates and the files behind these settings." },
];

/** The Terminal page is split: its settings do not fit one screen, and the first two parts share the preview. */
export type TerminalTab = "colours" | "text" | "behaviour";

export const TERMINAL_TABS: { value: TerminalTab; label: string }[] = [
	{ value: "colours", label: "Colours and background" },
	{ value: "text", label: "Text and layout" },
	{ value: "behaviour", label: "Behaviour" },
];

export const ARTS: { value: Art; label: string }[] = [
	{ value: "aurora", label: "Aurora" },
	{ value: "dusk", label: "Dusk" },
	{ value: "contours", label: "Contours" },
	{ value: "tide", label: "Tide" },
	{ value: "nebula", label: "Nebula" },
	{ value: "ember", label: "Ember" },
	{ value: "sakura", label: "Sakura" },
	{ value: "forest", label: "Forest" },
	{ value: "synthwave", label: "Synthwave" },
	{ value: "eclipse", label: "Eclipse" },
	{ value: "dunes", label: "Dunes" },
	{ value: "orbit", label: "Orbit" },
	{ value: "city", label: "City" },
	{ value: "snow", label: "Snow" },
	{ value: "abyss", label: "Abyss" },
	{ value: "lanterns", label: "Lanterns" },
	{ value: "galaxy", label: "Galaxy" },
	{ value: "koi", label: "Koi" },
	{ value: "matrix", label: "Matrix" },
	{ value: "lighthouse", label: "Lighthouse" },
	{ value: "balloons", label: "Balloons" },
	{ value: "prism", label: "Prism" },
];
export const SIDEBARS: { value: SidebarStyle; label: string }[] = [
	{ value: "activity", label: "Hosts + open tabs" },
	{ value: "compact", label: "Hosts only" },
];
export const HOST_SORT_OPTIONS: { value: HostSort; label: string }[] = [
	{ value: "manual", label: "Manual" },
	{ value: "recent", label: "Recent" },
	{ value: "alpha", label: "A–Z" },
];
export const OPEN_WITH_OPTIONS: { value: OpenWith; label: string }[] = [
	{ value: "shell", label: "Terminal" },
	{ value: "files", label: "Files" },
];
/** Six choices, some long: a dropdown, not a segmented control. */
export const HOST_ROW_LABELS: Record<HostRowField, string> = {
	none: "Nothing",
	hostname: "Hostname",
	target: "user@host:port",
	description: "Description",
	tags: "Tags",
	group: "Group",
};
export const THEMES = [
	{ value: "dark", label: "Dark" },
	{ value: "light", label: "Light" },
	{ value: "os2", label: "OS/2" },
] as const;
export const TERMINAL_LOOKS: { value: TerminalStyle; label: string }[] = [
	{ value: "dark", label: "Dark" },
	{ value: "match", label: "Match app" },
	{ value: "glass", label: "Glass" },
];
export const BACKDROPS: { value: Backdrop; label: string }[] = [
	{ value: "blur", label: "Blur" },
	{ value: "acrylic", label: "Acrylic" },
	{ value: "clear", label: "Clear" },
];
export const SEASONALS: { value: SeasonalStyle; label: string }[] = [
	{ value: "off", label: "Off" },
	{ value: "subtle", label: "Subtle" },
	{ value: "playful", label: "Playful" },
];
export const SEASON_LABELS: Record<SeasonChoice, string> = {
	auto: "By date",
	winter: "Winter",
	spring: "Spring",
	summer: "Summer",
	autumn: "Autumn",
};
export const CURSORS: { value: CursorStyle; label: string }[] = [
	{ value: "block", label: "Block" },
	{ value: "bar", label: "Bar" },
	{ value: "underline", label: "Underline" },
];
/** Common coding fonts, the bundled one first; offered only while the installed ones are not known. */
export const FONTS = [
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
export const FITS: { value: ImageFit; label: string }[] = [
	{ value: "cover", label: "Fill" },
	{ value: "contain", label: "Fit" },
	{ value: "stretch", label: "Stretch" },
	{ value: "tile", label: "Tile" },
];
export const POSITION_LABELS: Record<ImagePosition, string> = {
	center: "Center",
	top: "Top",
	bottom: "Bottom",
	left: "Left",
	right: "Right",
};
/** The usual terminal editors; any other command can still be typed. */
export const EDITORS = [
	{ value: "vim", hint: "Vim" },
	{ value: "nvim", hint: "Neovim" },
	{ value: "nano", hint: "simple" },
	{ value: "hx", hint: "Helix" },
	{ value: "micro", hint: "desktop-style keys" },
	{ value: "emacs -nw", hint: "Emacs" },
	{ value: "vi", hint: "on every server" },
];
/** Ways to follow a growing file; any other command can still be typed. */
export const FOLLOWERS = [
	{ value: "tail -n 200 -F", hint: "live, survives log rotation" },
	{ value: "less +F", hint: "Ctrl+C to scroll and search, F to follow" },
	{ value: "tail -f", hint: "plain" },
];

/** One setting's row: where it sits, its words, when it applies, and how it goes back to default. */
export interface SettingDef {
	/** Names the control in SettingsDialog.svelte, and the row in search. */
	id: string;
	section: SectionId;
	/** The part of the Terminal page the row sits in. */
	tab?: TerminalTab;
	/** The heading of the card the row sits in on its page. */
	group: string;
	title: string;
	hint?: string;
	/** The control's element id, for the title's for=. */
	forId?: string;
	/** The control takes the full width under the title (the background tiles). */
	stacked?: boolean;
	/** Shown only while this holds (SET-10); a row without it always shows. */
	visible?: () => boolean;
	/** The row this one needs. Stands in for this row in search while this row is hidden. */
	dependsOn?: string;
	isModified: () => boolean;
	reset: () => void;
}

/** The keys settings.reset takes: the plain settings, not shortcuts or the per-host map. */
type ResettableKey = Parameters<typeof settings.reset>[0] & keyof Settings;

function fromSettings<K extends ResettableKey>(key: K) {
	return {
		isModified: () => settings[key] !== settingsDefaults[key],
		reset: () => settings.reset(key),
	};
}

function fromAppearance<K extends keyof Appearance>(key: K) {
	return {
		isModified: () => appearance[key] !== appearanceDefaults[key],
		reset: () => appearance.set({ [key]: appearanceDefaults[key] } as Partial<Appearance>),
	};
}

const hasTerminalImage = () => !!terminalImage.image;

/** Every setting, in the order the pages and search results show them. */
export const SETTINGS: SettingDef[] = [
	// General
	{ id: "theme", section: "general", group: "Interface", title: "Theme", hint: "Light, dark or OS/2 Warp chrome.", ...fromSettings("theme") },
	{
		id: "vimMode",
		section: "general",
		group: "Editing",
		title: "Vim mode",
		hint: "Vim in the editor (:w saves) and j k h l, gg G, Ctrl+D/U in the file tree and host list. Off: the editor edits like any other, lists use the arrow keys.",
		forId: "setting-vimMode",
		...fromSettings("vimMode"),
	},
	{
		id: "autoSave",
		section: "general",
		group: "Editing",
		title: "Auto save",
		hint: "Saves a file a second after you stop typing.",
		forId: "setting-autoSave",
		...fromSettings("autoSave"),
	},
	{
		id: "wrapLogs",
		section: "general",
		group: "Docker",
		title: "Wrap log lines",
		hint: "Breaks long lines of a container's logs. Off: they scroll sideways.",
		forId: "setting-wrapLogs",
		...fromSettings("wrapLogs"),
	},
	{
		id: "openWith",
		section: "general",
		group: "Hosts",
		title: "Open hosts with",
		hint: "What Enter or a double-click on a host opens; Ctrl+Enter opens the other. A host can choose its own under Edit → Advanced.",
		...fromSettings("openWith"),
	},
	{
		id: "autoReconnect",
		section: "general",
		group: "Hosts",
		title: "Reconnect automatically",
		hint: "Brings a lost connection back with its shells and tunnels. Stops, and tells you, when the server asks for a password or code.",
		forId: "setting-autoReconnect",
		...fromSettings("autoReconnect"),
	},
	{
		id: "pickerShortcut",
		section: "general",
		group: "From any app",
		title: "Overlay shortcut",
		hint: "A system-wide hotkey for a small overlay over whatever app you are in: pick a host or an open tab, and hui comes up there.",
		forId: "setting-pickerShortcut",
		isModified: () => PICKER_ID in settings.shortcuts,
		reset: () => {
			const { [PICKER_ID]: _, ...shortcuts } = settings.shortcuts;
			settings.set({ shortcuts });
		},
	},
	{
		id: "restoreTabs",
		section: "general",
		group: "Start and background",
		title: "Reopen tabs on start",
		hint: "Brings back the tabs and splits you quit with. Each connects when you first look at it. Programs that ran in a shell are gone, unless they run in tmux or the like.",
		forId: "setting-restoreTabs",
		...fromSettings("restoreTabs"),
	},
	{
		id: "keepRunning",
		section: "general",
		group: "Start and background",
		title: "Keep running in the background",
		hint: "Closing the window leaves hui only in the tray or menu bar, not in the taskbar or Dock, with its connections and the system-wide shortcut. Starting hui again brings the window back.",
		forId: "setting-keepRunning",
		...fromSettings("keepRunning"),
	},
	{
		id: "startAtLogin",
		section: "general",
		group: "Start and background",
		title: "Start at login",
		hint: "hui starts in the background, without its window.",
		forId: "setting-startAtLogin",
		// Still shown while it is on, so it can be switched off.
		visible: () => settings.keepRunning || loginStart.on,
		dependsOn: "keepRunning",
		isModified: () => loginStart.on,
		reset: () => void loginStart.set(false),
	},

	// Appearance
	{
		id: "background",
		section: "appearance",
		group: "Background",
		title: "Background",
		hint: "Art, a photo of your own or none. The accent colour follows it.",
		stacked: true,
		...fromAppearance("background"),
	},
	{
		id: "seeThrough",
		section: "appearance",
		group: "Transparency",
		title: "See the desktop",
		hint: "The desktop shows through the window, blurred, under the background.",
		visible: () => canSeeDesktop,
		forId: "setting-seeThrough",
		...fromAppearance("seeThrough"),
	},
	{
		id: "seeThroughAmount",
		section: "appearance",
		group: "Transparency",
		title: "Window transparency",
		hint: "How much of the desktop shows through the window, its panels and the terminal.",
		visible: () => canSeeDesktop && appearance.seeThrough,
		dependsOn: "seeThrough",
		...fromAppearance("seeThroughAmount"),
	},
	{
		id: "backdrop",
		section: "appearance",
		group: "Transparency",
		title: "Desktop",
		hint: "Blur keeps the desktop's colours, Acrylic is Windows' frosted grey, Clear shows it sharp.",
		visible: () => canSeeDesktop && canPickBackdrop && appearance.seeThrough,
		dependsOn: "seeThrough",
		...fromAppearance("backdrop"),
	},
	{
		id: "seasonal",
		section: "appearance",
		group: "Seasons",
		title: "Seasonal touches",
		hint: "Snow in winter, a garden in spring, the beach in summer, leaves in autumn. Subtle keeps to a corner, Playful takes the whole start screen. With tabs open both move behind the host list.",
		...fromSettings("seasonal"),
	},
	{
		id: "season",
		section: "appearance",
		group: "Seasons",
		title: "Season",
		hint: "By date follows the northern hemisphere.",
		forId: "setting-season",
		visible: () => settings.seasonal !== "off",
		dependsOn: "seasonal",
		...fromSettings("season"),
	},

	// Sidebar
	{ id: "sidebarStyle", section: "sidebar", group: "Sidebar", title: "Sidebar", hint: "Show the open tabs above the host list.", ...fromSettings("sidebarStyle") },
	{ id: "hostSort", section: "sidebar", group: "Host list", title: "Host order", hint: "Manual keeps the order you drag hosts and folders into. Dragging switches to it.", ...fromSettings("hostSort") },
	{
		id: "hostRowSide",
		section: "sidebar",
		group: "Host rows",
		title: "Host row: right side",
		hint: "Shown dim next to the host's name. An address only on the host you point at or have selected.",
		forId: "setting-hostRowSide",
		...fromSettings("hostRowSide"),
	},
	{
		id: "hostRowSecond",
		section: "sidebar",
		group: "Host rows",
		title: "Host row: second line",
		hint: "A smaller line under the name. Hosts without that field stay one line.",
		forId: "setting-hostRowSecond",
		...fromSettings("hostRowSecond"),
	},

	// Terminal: colours and background
	{
		id: "colorScheme",
		section: "terminal",
		tab: "colours",
		group: "Colours",
		title: "Colour scheme",
		hint: "hui is the app's own look. The others bring their own colours and, unless the style is Glass, their own background.",
		stacked: true,
		...fromSettings("colorScheme"),
	},
	{
		id: "terminalStyle",
		section: "terminal",
		tab: "colours",
		group: "Background",
		title: "Style",
		hint: "Glass lets the window's background show through. Dark and Match app differ only with the hui scheme.",
		...fromSettings("terminalStyle"),
	},
	{
		id: "glassTransparency",
		section: "terminal",
		tab: "colours",
		group: "Background",
		title: "Glass transparency",
		hint: "How much of the background shows through the terminal.",
		visible: () => settings.terminalStyle === "glass",
		dependsOn: "terminalStyle",
		...fromSettings("glassTransparency"),
	},
	{
		id: "terminalImage",
		section: "terminal",
		tab: "colours",
		group: "Background",
		title: "Background image",
		hint: "Shown behind the text, over the terminal's background.",
		isModified: hasTerminalImage,
		reset: () => terminalImage.clear(),
	},
	{ id: "imageOpacity", section: "terminal", tab: "colours", group: "Background", title: "Image opacity", visible: hasTerminalImage, dependsOn: "terminalImage", ...fromSettings("imageOpacity") },
	{ id: "imageFit", section: "terminal", tab: "colours", group: "Background", title: "Image fit", visible: hasTerminalImage, dependsOn: "terminalImage", ...fromSettings("imageFit") },
	{
		id: "imagePosition",
		section: "terminal",
		tab: "colours",
		group: "Background",
		title: "Image position",
		hint: "Where the image sits when it does not fill the terminal.",
		forId: "terminal-image-position",
		visible: hasTerminalImage,
		dependsOn: "terminalImage",
		...fromSettings("imagePosition"),
	},

	// Terminal: text and layout
	{ id: "fontFamily", section: "terminal", tab: "text", group: "Text", title: "Font", hint: "Any monospaced font installed on this computer.", forId: "terminal-font", ...fromSettings("fontFamily") },
	{ id: "fontSize", section: "terminal", tab: "text", group: "Text", title: "Font size", ...fromSettings("fontSize") },
	{ id: "lineHeight", section: "terminal", tab: "text", group: "Text", title: "Line height", hint: "Space between rows, as a multiple of the font size.", ...fromSettings("lineHeight") },
	{ id: "letterSpacing", section: "terminal", tab: "text", group: "Text", title: "Letter spacing", ...fromSettings("letterSpacing") },
	{ id: "cursorStyle", section: "terminal", tab: "text", group: "Cursor", title: "Cursor shape", ...fromSettings("cursorStyle") },
	{ id: "cursorBlink", section: "terminal", tab: "text", group: "Cursor", title: "Blink cursor", forId: "setting-cursorBlink", ...fromSettings("cursorBlink") },
	{ id: "paddingX", section: "terminal", tab: "text", group: "Padding", title: "Padding left and right", ...fromSettings("paddingX") },
	{ id: "paddingY", section: "terminal", tab: "text", group: "Padding", title: "Padding top and bottom", ...fromSettings("paddingY") },

	// Terminal: behaviour
	{ id: "copyOnSelect", section: "terminal", tab: "behaviour", group: "Copy and paste", title: "Copy on select", hint: "Selecting text copies it, no Ctrl+C needed.", forId: "setting-copyOnSelect", ...fromSettings("copyOnSelect") },
	{
		id: "pasteProtection",
		section: "terminal",
		tab: "behaviour",
		group: "Copy and paste",
		title: "Ask before pasting several lines",
		hint: "Only when the shell would run each line on its own (no bracketed paste).",
		forId: "setting-pasteProtection",
		...fromSettings("pasteProtection"),
	},
	{ id: "scrollSpeed", section: "terminal", tab: "behaviour", group: "Scrolling and mouse", title: "Scroll speed", ...fromSettings("scrollSpeed") },
	{ id: "scrollback", section: "terminal", tab: "behaviour", group: "Scrolling and mouse", title: "Scrollback", hint: "Lines kept per terminal, 500 to 100 000.", forId: "terminal-scrollback", ...fromSettings("scrollback") },
	{
		id: "hideMouseWhileTyping",
		section: "terminal",
		tab: "behaviour",
		group: "Scrolling and mouse",
		title: "Hide mouse while typing",
		hint: "The pointer comes back when you move the mouse.",
		forId: "setting-hideMouse",
		...fromSettings("hideMouseWhileTyping"),
	},

	// Server
	{
		id: "editor",
		section: "server",
		group: "On the server",
		title: "Remote editor",
		hint: "Runs on the server when you open a file there. Pick one or type your own command.",
		forId: "terminal-editor",
		...fromSettings("editor"),
	},
	{
		id: "followCommand",
		section: "server",
		group: "On the server",
		title: "Follow command",
		hint: "Runs on the server when you follow a file, e.g. a log. The path is added at the end.",
		forId: "terminal-follow",
		...fromSettings("followCommand"),
	},
	{
		id: "serverPulse",
		section: "server",
		group: "Status bar",
		title: "Server load",
		hint: "Shows the CPU and memory of the Linux server you are looking at. Read every 5 seconds over the open connection; nothing is installed there.",
		forId: "setting-serverPulse",
		...fromSettings("serverPulse"),
	},
	// About
	{
		id: "showWhatsNew",
		section: "about",
		group: "hui",
		title: "Show what's new after an update",
		hint: "Opens the changelog once when a new version starts.",
		forId: "setting-showWhatsNew",
		...fromSettings("showWhatsNew"),
	},
];

/** The rows of a section, in order, whether or not they apply right now. */
export function rowsIn(section: SectionId): SettingDef[] {
	return SETTINGS.filter((r) => r.section === section);
}

export function isVisible(r: SettingDef): boolean {
	return r.visible?.() !== false;
}

/**
 * The row a search hit shows: itself when it applies, else the setting it depends on (SET-10),
 * else nothing (a setting that is not on this platform at all).
 */
export function shownFor(r: SettingDef): SettingDef | undefined {
	if (isVisible(r)) return r;
	const parent = SETTINGS.find((x) => x.id === r.dependsOn);
	return parent && isVisible(parent) ? parent : undefined;
}

/** Case-insensitive substring of the title or the hint. */
export function matches(r: SettingDef, needle: string): boolean {
	return r.title.toLowerCase().includes(needle) || (r.hint ?? "").toLowerCase().includes(needle);
}
