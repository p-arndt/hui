// The light an art throws behind the whole window: the art out of focus, at a twentieth of its size. As a
// CSS filter it had to be a layer of its own, which WebKit keeps at the size it is shown, more than
// once; as a small picture stretched over the window it needs none and looks the same.
import { ART_HEIGHT, ART_WIDTH } from "$lib/backdrop-art";

/** The size of the picture; app.css shows it twenty times as large. */
export const AMBIENT = { width: 55, height: 32 };
const BLUR = 7;

/** Draws image into canvas, blurred and with its colours turned up by saturate, as CSS filters would. */
export function paintAmbient(canvas: HTMLCanvasElement, image: CanvasImageSource, saturate: number): void {
  const { width, height } = AMBIENT;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return;
  g.clearRect(0, 0, width, height);
  g.drawImage(image, 0, 0, width, (width * ART_HEIGHT) / ART_WIDTH);
  const picture = g.getImageData(0, 0, width, height);
  blur(picture.data, width, height, BLUR);
  saturateBy(picture.data, saturate);
  g.putImageData(picture, 0, 0);
}

/** A Gaussian blur of an opaque picture on nothing: it thins out towards the edges. */
export function blur(data: Uint8ClampedArray, width: number, height: number, sigma: number): void {
  const reach = Math.ceil(sigma * 3);
  const kernel = Float32Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((a, b) => a + b, 0);
  const pass = (from: Float32Array, lines: number, length: number, line: number, step: number): Float32Array => {
    const to = new Float32Array(from.length);
    for (let l = 0; l < lines; l++)
      for (let i = 0; i < length; i++)
        for (let k = Math.max(0, i - reach); k <= Math.min(length - 1, i + reach); k++) {
          const w = kernel[k - i + reach] / sum;
          for (let c = 0; c < 4; c++) to[(l * line + i * step) * 4 + c] += from[(l * line + k * step) * 4 + c] * w;
        }
    return to;
  };
  const across = pass(Float32Array.from(data), height, width, width, 1);
  const out = pass(across, width, height, 1, width);
  for (let i = 0; i < out.length; i += 4) {
    const alpha = out[i + 3] / 255;
    for (let c = 0; c < 3; c++) data[i + c] = out[i + c] / alpha;
    data[i + 3] = out[i + 3];
  }
}

/** CSS saturate(s). */
export function saturateBy(data: Uint8ClampedArray, s: number): void {
  for (let i = 0; i < data.length; i += 4) {
    const grey = (1 - s) * (0.213 * data[i] + 0.715 * data[i + 1] + 0.072 * data[i + 2]);
    for (let c = 0; c < 3; c++) data[i + c] = grey + s * data[i + c];
  }
}
