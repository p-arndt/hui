import { SettingsService } from '$bindings/hui/services/index';
import { WindowService } from '$bindings/hui/services';
import { canPickBackdrop, defaults, type Appearance, type Background } from '$lib/appearance';
import { dataUrlToBlob } from '$lib/image-file';
import type { FileSettings } from '$lib/settings-file';

/**
 * The window's backdrop (the accent follows the backdrop). The values live in settings.json; the
 * photo is a file in the images folder, shown here as a data URL.
 */
export class AppearanceState implements Appearance {
	background = $state<Appearance['background']>(defaults.background);
	/** The window photo as a data URL, for display. */
	image = $state('');
	/** File name of the photo in the images folder, "" for none; this is what settings.json holds. */
	imageName = $state('');
	seeThrough = $state(defaults.seeThrough);
	seeThroughAmount = $state(defaults.seeThroughAmount);
	backdrop = $state<Appearance['backdrop']>(defaults.backdrop);
	/** The backdrop last sent to the window, so apply() only calls out when it changes. */
	#sentBackdrop = '';
	/** The photo last handed to the stylesheet, and the blob URL it got. */
	#sentImage = '';
	#imageUrl = '';
	/** Counts photo changes, so a save or load that was overtaken by a newer one is dropped. */
	#seq = 0;
	/** Set when the photo could not be saved, loaded or removed. */
	error = $state('');
	/** Called after a change settings.json holds; settings-file.svelte.ts writes the file. */
	onChange: (() => void) | null = null;

	/** The photo named in settings.json could not be loaded; the window falls back to the default art. */
	imageMissing = $state(false);

	/** What the window shows: "custom" without a loadable photo would be an empty window, so it shows the default art. */
	get shownBackground(): Background {
		return this.background === 'custom' && (this.imageMissing || !this.imageName) ? defaults.background : this.background;
	}

	set(patch: Partial<Appearance>) {
		const { image, ...rest } = patch;
		if (image === undefined) {
			Object.assign(this, rest);
			this.onChange?.();
			return;
		}
		// The rest (background: "custom", say) waits for the photo: applied before it is saved, a
		// failed save would leave a custom background with no photo behind it.
		void this.replaceImage(image, rest);
	}

	/** Takes the window's values from settings.json; the photo is adoptImage's business. */
	adopt(v: FileSettings) {
		this.background = v.background;
		this.seeThrough = v.seeThrough;
		this.seeThroughAmount = v.seeThroughAmount;
		this.backdrop = v.backdrop;
	}

	/**
	 * Takes the photo settings.json names, loading it from the images folder unless the caller
	 * already has it as url. A photo that cannot be loaded shows nothing and sets error. Once a new
	 * name has loaded, the file it replaces (a hand edit of settings.json) is deleted; a name that
	 * fails to load keeps the old file, so fixing a typo brings the photo back.
	 */
	async adoptImage(name: string, url = ''): Promise<void> {
		const old = this.imageName;
		if (!name) {
			this.#seq++;
			this.image = '';
			this.imageName = '';
			this.imageMissing = false;
			this.error = '';
			return;
		}
		if (name === old && this.image) return;
		const seq = ++this.#seq;
		this.imageName = name;
		this.imageMissing = false;
		if (url) {
			this.image = url;
			this.error = '';
			return;
		}
		this.image = '';
		try {
			const loaded = await SettingsService.LoadImage(name);
			if (seq !== this.#seq) return;
			this.image = loaded;
			this.error = '';
			if (old && old !== name) void SettingsService.DeleteImage(old).catch(() => {});
		} catch {
			if (seq !== this.#seq) return;
			this.imageMissing = true;
			this.error = 'The window photo is missing or cannot be read.';
		}
	}

	/**
	 * Saves a new photo into the images folder, then applies rest (e.g. background: "custom") and
	 * deletes the copy it replaces. A failed save changes nothing.
	 */
	private async replaceImage(url: string, rest: Partial<Appearance>) {
		const seq = ++this.#seq;
		const old = this.imageName;
		if (!url) {
			Object.assign(this, rest);
			this.image = '';
			this.imageName = '';
			this.imageMissing = false;
			this.error = '';
			this.onChange?.();
			if (old) void SettingsService.DeleteImage(old).catch(() => {});
			return;
		}
		let name: string;
		try {
			name = await SettingsService.SaveImage(url);
		} catch (e) {
			if (seq === this.#seq) this.error = `Could not save the window photo: ${e}`;
			return;
		}
		if (seq !== this.#seq) {
			// A newer choice came in while this one was saved: its copy is not used.
			void SettingsService.DeleteImage(name).catch(() => {});
			return;
		}
		Object.assign(this, rest);
		this.image = url;
		this.imageName = name;
		this.imageMissing = false;
		this.error = '';
		if (old && old !== name) void SettingsService.DeleteImage(old).catch(() => {});
		this.onChange?.();
	}

	/**
	 * Hands the photo to the stylesheet as a blob URL: Chromium silently drops a custom property over
	 * 2 MB, which a photo's data URL easily is.
	 */
	#applyImage(root: HTMLElement) {
		if (this.image === this.#sentImage) return;
		const old = this.#imageUrl;
		this.#sentImage = this.image;
		this.#imageUrl = this.image ? URL.createObjectURL(dataUrlToBlob(this.image)) : '';
		root.style.setProperty('--custom-background', this.#imageUrl ? `url("${this.#imageUrl}")` : 'none');
		if (old) URL.revokeObjectURL(old);
	}

	/** Mirrors the settings onto <html>, where the stylesheet picks them up. */
	apply(root: HTMLElement) {
		root.dataset.background = this.shownBackground;
		root.toggleAttribute('data-see-through', this.seeThrough);
		root.style.setProperty('--see-t', String(this.seeThroughAmount / 100));
		root.dataset.backdrop = this.backdrop;
		// Without see-through the window is painted opaque, so Acrylic (the start-up state) is fine.
		const backdrop = this.seeThrough ? this.backdrop : 'acrylic';
		if (canPickBackdrop && backdrop !== this.#sentBackdrop) {
			this.#sentBackdrop = backdrop;
			WindowService.SetBackdrop(backdrop).catch(() => {});
		}
		this.#applyImage(root);
	}
}

export const appearance = new AppearanceState();
