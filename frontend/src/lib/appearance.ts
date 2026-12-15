export const APPEARANCE_KEY = 'hui.appearance';

export const backgrounds = [
	'none',
	'aurora',
	'dusk',
	'contours',
	'tide',
	'nebula',
	'ember',
	'custom'
] as const;
export type Background = (typeof backgrounds)[number];
export type Art = Exclude<Background, 'none' | 'custom'>;

/** The OS draws a blurred desktop behind the window: Acrylic on Windows, vibrancy on macOS. */
export const canSeeDesktop =
	typeof navigator !== 'undefined' && /Windows|Mac/.test(navigator.userAgent);

export interface Appearance {
	background: Background;
	/** A data: URL, only for the custom background. */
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

/** Whole numbers 0 to 100; anything else (missing, older data) falls back to the default. */
export function clampAmount(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return defaults.seeThroughAmount;
	return Math.min(100, Math.max(0, Math.round(value)));
}

const IMAGE_URL = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]*={0,2}$/i;

function oneOf<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
	return list.includes(value as T) ? (value as T) : fallback;
}

export function parseAppearance(value: string | null): Appearance {
	let data: Record<string, unknown>;
	try {
		data = JSON.parse(value ?? '{}') ?? {};
	} catch {
		return { ...defaults };
	}
	const image = typeof data.image === 'string' && IMAGE_URL.test(data.image) ? data.image : '';
	// 'desktop' was briefly a background of its own; it is the switch now, over the default art.
	const wasDesktop = data.background === 'desktop';
	let background = oneOf(backgrounds, data.background, defaults.background);
	// A custom background without its image would be an empty window.
	if (background === 'custom' && !image) background = defaults.background;
	return {
		background,
		image,
		seeThrough: canSeeDesktop && (data.seeThrough === true || wasDesktop),
		seeThroughAmount: clampAmount(data.seeThroughAmount),
		backdrop: oneOf(backdrops, data.backdrop, defaults.backdrop)
	};
}
