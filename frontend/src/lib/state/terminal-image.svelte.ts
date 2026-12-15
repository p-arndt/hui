// The terminal's background image (Ghostty's background-image), kept apart from the settings
// so the settings JSON stays small. Stored downscaled: it shares localStorage with the window
// photo, and a full-size data URL of each would not fit.

const KEY = "hui.terminalImage";
const IMAGE_URL = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]*={0,2}$/i;
/** Longest side after downscaling; sharp enough behind text on a large screen. */
const MAX_SIDE = 2048;
/**
 * What this image may take, in characters: the webview gives an origin about 5 million, and the
 * window photo and the settings must still fit next to it, or saving those would start failing.
 */
const BUDGET = 4_500_000;

/** Characters the rest of localStorage holds, this image left out. */
function othersSize(): number {
  let n = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k !== KEY) n += k.length + (localStorage.getItem(k)?.length ?? 0);
    }
  } catch {
    // Unreadable storage: assume it is empty and let setItem decide.
  }
  return n;
}

function load(): string {
  try {
    const v = localStorage.getItem(KEY) ?? "";
    return IMAGE_URL.test(v) ? v : "";
  } catch {
    return "";
  }
}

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
  image = $state(load());
  error = $state("");

  async choose(file: File): Promise<void> {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20_000_000) {
      this.error = "Choose a PNG, JPEG or WebP image up to 20 MB.";
      return;
    }
    // Smaller and softer until it fits next to everything else.
    const room = BUDGET - othersSize();
    let url = "";
    try {
      for (const [side, quality] of [[MAX_SIDE, 0.85], [1600, 0.75], [1200, 0.7]] as const) {
        url = await shrink(file, side, quality);
        if (url.length <= room) break;
      }
    } catch {
      this.error = "Could not read the image.";
      return;
    }
    if (url.length > room) {
      this.error = "Not enough room for this image next to the window photo. Try a smaller one.";
      return;
    }
    try {
      localStorage.setItem(KEY, url);
    } catch {
      this.error = "Could not save the image. Try a smaller one.";
      return;
    }
    this.image = url;
    this.error = "";
  }

  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing stored.
    }
    this.image = "";
    this.error = "";
  }
}

export const terminalImage = new TerminalImageState();
