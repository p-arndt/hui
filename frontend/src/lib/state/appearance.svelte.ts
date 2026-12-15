import { APPEARANCE_KEY, canPickBackdrop, defaults, parseAppearance, type Appearance } from '$lib/appearance';
import { WindowService } from '$bindings/hui/services';

/** The user's backdrop (the accent follows the backdrop), persisted in localStorage. */
export class AppearanceState implements Appearance {
	background = $state<Appearance['background']>('aurora');
	image = $state('');
	seeThrough = $state(false);
	seeThroughAmount = $state(defaults.seeThroughAmount);
	backdrop = $state<Appearance['backdrop']>(defaults.backdrop);
	/** The backdrop last sent to the window, so apply() only calls out when it changes. */
	#sentBackdrop = '';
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
			seeThrough: this.seeThrough,
			seeThroughAmount: this.seeThroughAmount,
			backdrop: this.backdrop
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
		root.style.setProperty('--see-t', String(this.seeThroughAmount / 100));
		root.dataset.backdrop = this.backdrop;
		// Without see-through the window is painted opaque, so Acrylic (the start-up state) is fine.
		const backdrop = this.seeThrough ? this.backdrop : 'acrylic';
		if (canPickBackdrop && backdrop !== this.#sentBackdrop) {
			this.#sentBackdrop = backdrop;
			WindowService.SetBackdrop(backdrop).catch(() => {});
		}
		root.style.setProperty('--custom-background', this.image ? `url("${this.image}")` : 'none');
	}
}

export const appearance = new AppearanceState(
	typeof localStorage === 'undefined' ? null : localStorage
);
