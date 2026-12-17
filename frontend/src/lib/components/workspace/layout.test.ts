import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDrag, drag, measureGroups, rects, trackGroup, zoneAt, zoneRect } from "./layout.svelte";

// Fake layout: the group sits at (150, 70) inside an area at (100, 50).
let groupRect = { left: 150, top: 70, width: 200, height: 100 };
const areaRect = { left: 100, top: 50, width: 800, height: 600 };
let area: { getBoundingClientRect: () => typeof areaRect } | null;
let observerCallback: (() => void) | null;
let disconnected: boolean;

class FakeResizeObserver {
  constructor(cb: () => void) {
    observerCallback = cb;
  }
  observe() {}
  disconnect() {
    disconnected = true;
  }
}

function fakeEl(): HTMLElement {
  return {
    closest: () => area,
    getBoundingClientRect: () => groupRect,
  } as unknown as HTMLElement;
}

function clearRects() {
  for (const k of Object.keys(rects)) delete rects[k];
}

beforeEach(() => {
  groupRect = { left: 150, top: 70, width: 200, height: 100 };
  area = { getBoundingClientRect: () => areaRect };
  observerCallback = null;
  disconnected = false;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  clearRects();
  clearDrag();
  vi.unstubAllGlobals();
});

describe("trackGroup", () => {
  it("stores the group's rectangle relative to the body area", () => {
    const stop = trackGroup("g1", fakeEl());
    expect(rects.g1).toEqual({ left: 50, top: 20, width: 200, height: 100 });
    stop();
  });

  it("stores nothing when there is no body-origin ancestor", () => {
    area = null;
    const stop = trackGroup("g1", fakeEl());
    expect(rects.g1).toBeUndefined();
    stop();
  });

  it("keeps the same stored object when a re-measure gives the same numbers", () => {
    const stop = trackGroup("g1", fakeEl());
    const first = rects.g1;
    observerCallback?.();
    expect(rects.g1).toBe(first);
    stop();
  });

  it("updates the stored rectangle when the group moves or resizes", () => {
    const stop = trackGroup("g1", fakeEl());
    groupRect = { left: 300, top: 70, width: 400, height: 100 };
    observerCallback?.();
    expect(rects.g1).toEqual({ left: 200, top: 20, width: 400, height: 100 });
    stop();
  });

  it("re-measures every tracked group on measureGroups", () => {
    const stop = trackGroup("g1", fakeEl());
    groupRect = { left: 110, top: 60, width: 50, height: 50 };
    measureGroups();
    expect(rects.g1).toEqual({ left: 10, top: 10, width: 50, height: 50 });
    stop();
  });

  it("removes the rectangle, disconnects the observer, and stops measuring on cleanup", () => {
    const stop = trackGroup("g1", fakeEl());
    stop();
    expect(disconnected).toBe(true);
    expect(rects.g1).toBeUndefined();
    groupRect = { left: 999, top: 999, width: 1, height: 1 };
    measureGroups();
    expect(rects.g1).toBeUndefined();
  });
});

describe("zoneAt", () => {
  beforeEach(() => {
    rects.g = { left: 0, top: 0, width: 100, height: 100 };
  });

  it("is null outside every group", () => {
    expect(zoneAt(-1, 50)).toBeNull();
    expect(zoneAt(50, 101)).toBeNull();
  });

  it("is the centre of a group away from its edges", () => {
    expect(zoneAt(50, 50)).toEqual({ groupId: "g", side: "center" });
  });

  it("is the nearest edge within a quarter of the size", () => {
    expect(zoneAt(10, 50)).toEqual({ groupId: "g", side: "left" });
    expect(zoneAt(90, 50)).toEqual({ groupId: "g", side: "right" });
    expect(zoneAt(50, 10)).toEqual({ groupId: "g", side: "top" });
    expect(zoneAt(50, 90)).toEqual({ groupId: "g", side: "bottom" });
  });

  it("is the centre exactly at a quarter of the size", () => {
    expect(zoneAt(25, 50)).toEqual({ groupId: "g", side: "center" });
    expect(zoneAt(75, 50)).toEqual({ groupId: "g", side: "center" });
  });

  it("includes the far edges of the group", () => {
    expect(zoneAt(100, 50)).toEqual({ groupId: "g", side: "right" });
    expect(zoneAt(50, 100)).toEqual({ groupId: "g", side: "bottom" });
  });

  it("picks the closest edge in a corner", () => {
    expect(zoneAt(5, 20)).toEqual({ groupId: "g", side: "left" });
    expect(zoneAt(20, 5)).toEqual({ groupId: "g", side: "top" });
  });

  it("skips groups with no size", () => {
    rects.g = { left: 0, top: 0, width: 0, height: 100 };
    expect(zoneAt(0, 50)).toBeNull();
  });
});

describe("zoneRect", () => {
  const r = { left: 10, top: 20, width: 200, height: 100 };

  beforeEach(() => {
    rects.g = r;
  });

  it("is the left half for a left zone", () => {
    expect(zoneRect({ groupId: "g", side: "left" })).toEqual({ left: 10, top: 20, width: 100, height: 100 });
  });

  it("is the right half for a right zone", () => {
    expect(zoneRect({ groupId: "g", side: "right" })).toEqual({ left: 110, top: 20, width: 100, height: 100 });
  });

  it("is the top half for a top zone", () => {
    expect(zoneRect({ groupId: "g", side: "top" })).toEqual({ left: 10, top: 20, width: 200, height: 50 });
  });

  it("is the bottom half for a bottom zone", () => {
    expect(zoneRect({ groupId: "g", side: "bottom" })).toEqual({ left: 10, top: 70, width: 200, height: 50 });
  });

  it("is the whole group for a centre zone", () => {
    expect(zoneRect({ groupId: "g", side: "center" })).toEqual(r);
  });

  it("is null for an unknown group", () => {
    expect(zoneRect({ groupId: "nope", side: "left" })).toBeNull();
  });
});

describe("clearDrag", () => {
  it("resets the drag state", () => {
    drag.tabId = "t1";
    drag.bar = { groupId: "g", index: 2 };
    drag.zone = { groupId: "g", side: "left" };
    clearDrag();
    expect(drag).toEqual({ tabId: null, bar: null, zone: null });
  });
});
