import { APPEARANCE_KEY, parseAppearance, type Appearance } from '$lib/appearance';

/** The user's backdrop (the accent follows the backdrop), persisted in localStorage. */
export class AppearanceState implements Appearance {
	background = $state<Appearance['background']>('aurora');
	image = $state('');
	seeThrough = $state(false);
	/** Set when the settings could not be saved, usually because the image is too big. */
	error = $state('');

	constructor(private storage: Storage | null) {
		Object.assign(this, parseAppearance(storage?.getItem(APPEARANCE_KEY) ?? null));
	}

	set(patch: Partial<Appearance>) {
		Object.assign(this, patch);
		const saved: Appearance = {
			background: this.background,
			image: this.image,
			seeThrough: this.seeThrough
		};
		try {
			this.storage?.setItem(APPEARANCE_KEY, JSON.stringify(saved));
			this.error = '';
		} catch {
			this.error = 'Could not save the appearance. Try a smaller image.';
		}
	}

	/** Mirrors the settings onto <html>, where the stylesheet picks them up. */
	apply(root: HTMLElement) {
		root.dataset.background = this.background;
		root.toggleAttribute('data-see-through', this.seeThrough);
		root.style.setProperty('--custom-background', this.image ? `url("${this.image}")` : 'none');
	}
}

export const appearance = new AppearanceState(
	typeof localStorage === 'undefined' ? null : localStorage
);
