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
}

export const defaults: Appearance = { background: 'aurora', image: '', seeThrough: false };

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
		seeThrough: canSeeDesktop && (data.seeThrough === true || wasDesktop)
	};
}
