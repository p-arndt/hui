const TYPES = ["image/png", "image/jpeg", "image/webp"];
/** A file up to this size that needs no downscaling is kept as it is: no quality or transparency is lost. */
const KEEP_BYTES = 2_000_000;
const QUALITY = 0.85;

/**
 * Reads a picked image as a data URL, at most maxSide px on its longest side, however big the file
 * is. A large one is re-encoded as WebP, or JPEG where the webview cannot encode WebP. Throws an
 * Error whose message can be shown to the user.
 */
export async function readImage(file: File, maxSide: number): Promise<string> {
  if (!TYPES.includes(file.type)) throw new Error("Choose a PNG, JPEG or WebP image.");
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= KEEP_BYTES) {
      bitmap.close();
      return await dataUrl(file);
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const url = canvas.toDataURL("image/webp", QUALITY);
    // A webview without a WebP encoder falls back to PNG, which can be large; JPEG is smaller.
    return url.startsWith("data:image/webp") ? url : canvas.toDataURL("image/jpeg", QUALITY);
  } catch {
    throw new Error("Could not read the image.");
  }
}

function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** The image behind a base64 data URL. */
export function dataUrlToBlob(url: string): Blob {
  const comma = url.indexOf(",");
  const bytes = Uint8Array.from(atob(url.slice(comma + 1)), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: url.slice("data:".length, url.indexOf(";")) });
}
