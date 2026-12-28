import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_MIN, SIDEBAR_RAIL, loadSidebarWidth, saveSidebarWidth, sidebarMax, sidebarWidth } from "./sidebar-width";

let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("sidebarWidth", () => {
  it("takes its share of the window until it has been resized", () => {
    expect(sidebarWidth(null, 1280)).toBe(282);
  });

  it("snaps to the rail or the narrowest list, whichever is closer, in every window", () => {
    for (const window of [1280, 2560]) {
      expect(sidebarWidth(-50, window)).toBe(SIDEBAR_RAIL);
      expect(sidebarWidth(81, window)).toBe(SIDEBAR_RAIL);
      expect(sidebarWidth(82, window)).toBe(SIDEBAR_MIN);
      expect(sidebarWidth(121, window)).toBe(121);
    }
  });

  it("keeps the chosen width when the window grows and gives way when it shrinks", () => {
    expect(sidebarWidth(400, 2560)).toBe(400);
    expect(sidebarWidth(400, 1000)).toBe(360);
  });

  it("never lets the maximum fall below the minimum", () => {
    expect(sidebarMax(200)).toBe(SIDEBAR_MIN);
    expect(sidebarWidth(300, 200)).toBe(SIDEBAR_MIN);
  });
});

describe("the saved width", () => {
  it("is null before the first resize and when it cannot be read", () => {
    expect(loadSidebarWidth()).toBeNull();
    stored.set("hui.sidebar.width", "wide");
    expect(loadSidebarWidth()).toBeNull();
  });

  it("comes back as it was saved", () => {
    saveSidebarWidth(164);
    expect(loadSidebarWidth()).toBe(164);
  });
});
