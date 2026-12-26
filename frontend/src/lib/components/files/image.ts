// Pure helpers for showing images from the server.

export const SVG = "image/svg+xml";

/** Up to here an SVG's source can be edited, as for any other file (ReadText in Go). */
const MAX_SOURCE_BYTES = 512 * 1024;

/** What the preview shows: an object URL (its owner revokes it), the type and the size in bytes. */
export interface ShownImage {
  url: string;
  mime: string;
  size: number;
}

/** The bytes behind the base64 string a Go []byte arrives as. */
export function fromBase64(data: string): Uint8Array<ArrayBuffer> {
  const raw = atob(data);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** An SVG's text for the editor, or null when it is too large or would not survive a save as UTF-8. */
export function svgSource(bytes: Uint8Array): string | null {
  if (bytes.length > MAX_SOURCE_BYTES) return null;
  try {
    // ignoreBOM keeps a byte order mark in the text, so saving writes it back.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** "image/svg+xml" to "SVG", "image/x-icon" to "ICO". */
export function imageLabel(mime: string): string {
  if (mime === "image/x-icon") return "ICO";
  return mime.replace(/^image\//, "").replace(/\+.*$/, "").toUpperCase();
}
