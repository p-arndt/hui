// The window's appearance: its background, the desktop behind it and how the desktop is drawn.
// The values are kept in settings.json (see settings-file.ts); this file holds the lists and defaults.

export const backgrounds = [
	'none',
	'aurora',
	'dusk',
	'contours',
	'tide',
	'nebula',
	'ember',
	'sakura',
	'forest',
	'synthwave',
	'eclipse',
	'dunes',
	'orbit',
	'city',
	'snow',
	'abyss',
	'lanterns',
	'galaxy',
	'koi',
	'matrix',
	'lighthouse',
	'balloons',
	'prism',
	'custom'
] as const;
export type Background = (typeof backgrounds)[number];
export type Art = Exclude<Background, 'none' | 'custom'>;

/** The OS draws a blurred desktop behind the window: Acrylic on Windows, vibrancy on macOS. */
export const canSeeDesktop =
	typeof navigator !== 'undefined' && /Windows|Mac/.test(navigator.userAgent);

export interface Appearance {
	background: Background;
	/** The window photo as a data: URL, for display; settings.json holds the file name it was saved as. */
	image: string;
	/** The desktop shows through the window, under the background; only where canSeeDesktop. */
	seeThrough: boolean;
	/** How far the desktop leads when seeThrough is on, 0 to 100: the veil, art and panels thin out. */
	seeThroughAmount: number;
	/** How Windows draws the desktop behind the window: blurred without a tint, Acrylic, or sharp. */
	backdrop: Backdrop;
}

export const backdrops = ['blur', 'acrylic', 'clear'] as const;
export type Backdrop = (typeof backdrops)[number];
/** Only Windows can switch the backdrop at run time; macOS keeps its vibrancy. */
export const canPickBackdrop = typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent);

export const defaults: Appearance = {
	background: 'aurora',
	image: '',
	seeThrough: false,
	seeThroughAmount: 60,
	backdrop: 'blur'
};
