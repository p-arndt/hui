// What the web view can do with a font name. CSS says nothing about a family it does not know and
// quietly takes the next one in the stack, so text is measured instead.

/** Width of text in px, set in the CSS font family list `family`. */
export type Measure = (text: string, family: string) => number;

/** Half a pixel at the size measured, far below any real difference in width. */
const same = (a: number, b: number) => Math.abs(a - b) < 0.5;

/** A missing font shows as its fallback, and these two fallbacks are not equally wide. */
export function isUsable(name: string, measure: Measure): boolean {
  const sample = "iiiiiWWWWW";
  return same(measure(sample, `"${name}", monospace`), measure(sample, `"${name}", serif`));
}

/** Every letter equally wide. A missing font is not: serif stands in for it. */
export function isMonospaced(name: string, measure: Measure): boolean {
  const family = `"${name}", serif`;
  return same(measure("iiiiiiiiii", family), measure("WWWWWWWWWW", family));
}

/** Measures in the page. Not on a canvas: there WKWebView leaves out the fonts the user installed. */
export function pageMeasure(): Measure {
  const probe = document.createElement("span");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;white-space:pre;letter-spacing:0";
  return (text, family) => {
    probe.style.font = `100px ${family}`;
    probe.textContent = text;
    document.body.append(probe);
    const { width } = probe.getBoundingClientRect();
    probe.remove();
    return width;
  };
}

/** An installed family that was probably meant by name: "MonoLisa" for "MonoLisa Variable". */
export function likelyFont(name: string, installed: string[]): string | undefined {
  const squash = (s: string) => s.toLowerCase().replace(/[\s_-]/g, "");
  const wanted = squash(name);
  if (wanted.length < 3) return undefined;
  return installed.find((f) => squash(f).startsWith(wanted)) ?? installed.find((f) => squash(f).includes(wanted));
}
