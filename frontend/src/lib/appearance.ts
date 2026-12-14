export const APPEARANCE_KEY = 'hui.appearance';

export const backgrounds = [
	'none',
	'aurora',
	'dusk',
	'contours',
	'tide',
	'nebula',
	'ember',
	'custom',
	'desktop'
] as const;
export type Background = (typeof backgrounds)[number];
export type Art = Exclude<Background, 'none' | 'custom' | 'desktop'>;

/** The OS draws a blurred desktop behind the window: Acrylic on Windows, vibrancy on macOS. */
export const canSeeDesktop =
	typeof navigator !== 'undefined' && /Windows|Mac/.test(navigator.userAgent);

export interface Appearance {
	background: Background;
	/** A data: URL, only for the custom background. */
	image: string;
}

export const defaults: Appearance = { background: 'aurora', image: '' };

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
	let background = oneOf(backgrounds, data.background, defaults.background);
	// A custom background without its image would be an empty window.
	if (background === 'custom' && !image) background = defaults.background;
	if (background === 'desktop' && !canSeeDesktop) background = defaults.background;
	return {
		background,
		image
	};
}
