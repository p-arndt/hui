import { beforeEach, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
});

const { whatsNew } = await import("./whats-new.svelte");

beforeEach(() => {
  whatsNew.open = false;
  store.clear();
});

it("opens once after an update", () => {
  store.set("hui.seenVersion", "0.12.0");
  whatsNew.greet("0.12.1", true, true);
  expect(whatsNew.open).toBe(true);
  expect(whatsNew.since).toBe("0.12.0");
  whatsNew.open = false;
  whatsNew.greet("0.12.1", true, true);
  expect(whatsNew.open).toBe(false);
});

it("opens after an update from a version that did not keep track", () => {
  whatsNew.greet("0.12.0", true, true);
  expect(whatsNew.open).toBe(true);
});

it("stays closed on a first start and in a source build", () => {
  whatsNew.greet("0.12.0", false, true);
  whatsNew.greet("dev", true, true);
  expect(whatsNew.open).toBe(false);
});

it("stays closed when turned off, and does not catch up once it is turned on again", () => {
  store.set("hui.seenVersion", "0.12.0");
  whatsNew.greet("0.12.1", true, false);
  expect(whatsNew.open).toBe(false);
  whatsNew.greet("0.12.1", true, true);
  expect(whatsNew.open).toBe(false);
});

it("opens again when the page is loaded again before it was closed", () => {
  store.set("hui.seenVersion", "0.12.0");
  whatsNew.greet("0.12.1", true, true);
  expect(store.get("hui.seenVersion")).toBe("0.12.0");
  whatsNew.open = false;
  expect(store.get("hui.seenVersion")).toBe("0.12.1");
});
