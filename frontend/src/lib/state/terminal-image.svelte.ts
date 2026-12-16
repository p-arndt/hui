// The terminal's background image (Ghostty's background-image). The file name lives in settings.json;
// the image itself is a file in the images folder, shown here as a data URL.
import { SettingsService } from "$bindings/hui/services/index";

/** Longest side after downscaling; sharp enough behind text on a large screen. */
const MAX_SIDE = 2048;

/**
 * Reads an image file and re-encodes it as WebP (JPEG where WebP cannot be encoded), at most
 * maxSide px on its longest side.
 */
async function shrink(file: File, maxSide: number, quality: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/webp", quality);
  // A webview without a WebP encoder falls back to PNG, which can be large; JPEG is smaller.
  return url.startsWith("data:image/webp") ? url : canvas.toDataURL("image/jpeg", quality);
}

class TerminalImageState {
  /** The image as a data URL, for display. */
  image = $state("");
  /** File name of the image in the images folder, "" for none; this is what settings.json holds. */
  imageName = $state("");
  error = $state("");
  /** Called after a change settings.json holds; settings-file.svelte.ts writes the file. */
  onChange: (() => void) | null = null;
  /** Counts image changes, so a save or load that was overtaken by a newer one is dropped. */
  #seq = 0;

  async choose(file: File): Promise<void> {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20_000_000) {
      this.error = "Choose a PNG, JPEG or WebP image up to 20 MB.";
      return;
    }
    let url: string;
    try {
      url = await shrink(file, MAX_SIDE, 0.85);
    } catch {
      this.error = "Could not read the image.";
      return;
    }
    const seq = ++this.#seq;
    const old = this.imageName;
    try {
      const name = await SettingsService.SaveImage(url);
      if (seq !== this.#seq) {
        void SettingsService.DeleteImage(name).catch(() => {});
        return;
      }
      this.image = url;
      this.imageName = name;
      this.error = "";
    } catch (e) {
      this.error = `Could not save the image: ${e}`;
      return;
    }
    if (old && old !== this.imageName) void SettingsService.DeleteImage(old).catch(() => {});
    this.onChange?.();
  }

  clear(): void {
    const old = this.imageName;
    this.#seq++;
    this.image = "";
    this.imageName = "";
    this.error = "";
    if (old) void SettingsService.DeleteImage(old).catch(() => {});
    this.onChange?.();
  }

  /**
   * Takes the image settings.json names, loading it unless the caller already has it as url. Once a
   * new name has loaded, the file it replaces (a hand edit of settings.json) is deleted; a name that
   * fails to load keeps the old file, so fixing a typo brings the image back.
   */
  async adoptImage(name: string, url = ""): Promise<void> {
    const old = this.imageName;
    if (!name) {
      this.#seq++;
      this.image = "";
      this.imageName = "";
      this.error = "";
      return;
    }
    if (name === old && this.image) return;
    const seq = ++this.#seq;
    this.imageName = name;
    if (url) {
      this.image = url;
      this.error = "";
      return;
    }
    this.image = "";
    try {
      const loaded = await SettingsService.LoadImage(name);
      if (seq !== this.#seq) return;
      this.image = loaded;
      this.error = "";
      if (old && old !== name) void SettingsService.DeleteImage(old).catch(() => {});
    } catch {
      if (seq === this.#seq) this.error = "The terminal image is missing or cannot be read.";
    }
  }
}

export const terminalImage = new TerminalImageState();
