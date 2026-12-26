import type { Terminal } from "@xterm/xterm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openTerminal } from "./open-terminal";

const real = class {} as unknown as typeof OffscreenCanvas;
const el = {} as HTMLElement;

/** A terminal that notes which canvas it finds while it opens. */
function terminal(fail = false) {
  const seen: unknown[] = [];
  const open = () => {
    seen.push(globalThis.OffscreenCanvas);
    if (fail) throw new Error("no");
  };
  return { seen, term: { open } as unknown as Terminal };
}

describe("openTerminal", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lets xterm measure in the page on macOS, and only while it opens", () => {
    vi.stubGlobal("OffscreenCanvas", real);
    const { seen, term } = terminal();
    openTerminal(term, el, true);
    expect(seen[0]).not.toBe(real);
    expect(globalThis.OffscreenCanvas).toBe(real);
  });

  it("puts the canvas back when opening fails", () => {
    vi.stubGlobal("OffscreenCanvas", real);
    expect(() => openTerminal(terminal(true).term, el, true)).toThrow("no");
    expect(globalThis.OffscreenCanvas).toBe(real);
  });

  it("leaves the canvas alone elsewhere", () => {
    vi.stubGlobal("OffscreenCanvas", real);
    const { seen, term } = terminal();
    openTerminal(term, el, false);
    expect(seen[0]).toBe(real);
  });
});
