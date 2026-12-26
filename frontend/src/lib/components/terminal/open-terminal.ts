import type { Terminal } from "@xterm/xterm";

/** Letters measured at once, so rounding does not add up across a row. */
const REPEAT = 32;

/** The little of a canvas that xterm measures its cell with, answered by the page. */
class PageCanvas {
  getContext() {
    const line = document.createElement("div");
    line.setAttribute("aria-hidden", "true");
    line.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;white-space:pre;letter-spacing:0";
    // Inline: its box is as high as the font, whatever the line height.
    const text = line.appendChild(document.createElement("span"));
    text.style.fontKerning = "none";
    return {
      font: "",
      measureText(s: string) {
        line.style.font = this.font;
        text.textContent = s.repeat(REPEAT);
        // On the body, not in the terminal: that has no size while its tab is hidden.
        document.body.append(line);
        const { width, height } = text.getBoundingClientRect();
        line.remove();
        // Whole pixels, as a canvas has them, so the rows of the system's fonts keep their height.
        return { width: width / REPEAT, fontBoundingBoxAscent: Math.round(height), fontBoundingBoxDescent: 0 };
      },
    };
  }
}

/**
 * Opens term in el. xterm sizes its cells with an OffscreenCanvas, and there WKWebView leaves out the
 * fonts the user installed: the letters would sit in the cells of another font. So on macOS xterm is
 * handed a stand-in while it opens, which is when it takes hold of the canvas.
 */
export function openTerminal(term: Terminal, el: HTMLElement, mac = navigator.userAgent.includes("Mac")): void {
  if (!mac) return term.open(el);
  const real = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = PageCanvas as unknown as typeof OffscreenCanvas;
  try {
    term.open(el);
  } finally {
    globalThis.OffscreenCanvas = real;
  }
}
