import { beforeEach, expect, it, vi } from "vitest";
import type { Host } from "$bindings/hui/services/index";

vi.mock("$bindings/hui/services/index", () => ({
  DesktopService: {},
  SessionService: {},
  HostService: {},
  SettingsService: {},
  WindowService: {},
  ConnStatus: {},
  OrderUpdate: class {},
  Forward: class {},
}));
vi.mock("@wailsio/runtime", () => ({ Events: { On: () => () => {}, Emit: () => {} } }));
vi.mock("$lib/keys.svelte", () => ({ keys: {}, focusContent: () => {} }));
vi.mock("$lib/state/login-start.svelte", () => ({ loginStart: {} }));

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const { ws } = await import("./workspace.svelte");
const { settings } = await import("./settings.svelte");
const { settingsFile } = await import("./settings-file.svelte");
const { sessionKeeper } = await import("./desktop.svelte");

const SAVED = JSON.stringify({ tabs: [{ kind: "shell", alias: "web", title: "web" }], active: 0, focused: true });
const web = { alias: "web" } as Host;
const titles = () => ws.tabs.map((t) => t.title);

beforeEach(() => {
  store.set("hui.session", SAVED);
  ws.tabs = [];
  ws.hosts = [web];
  settingsFile.loaded = true;
  settings.restoreTabs = true;
});

it("brings the tabs back once a settings.json that was broken at the start is fixed", () => {
  settingsFile.loaded = false;
  settings.restoreTabs = false;
  const keep = sessionKeeper();
  keep();
  settings.restoreTabs = true;
  settingsFile.loaded = true;
  keep();
  expect(titles()).toEqual(["web"]);
  expect(store.get("hui.session")).toContain("web");
});

it("brings the tabs back once the hosts load", () => {
  ws.hosts = [];
  const keep = sessionKeeper();
  keep();
  expect(store.get("hui.session")).toBe(SAVED);
  ws.hosts = [web];
  keep();
  expect(titles()).toEqual(["web"]);
});

it("does not bring back old tabs when the setting is only switched on later", () => {
  settings.restoreTabs = false;
  const keep = sessionKeeper();
  keep();
  settings.restoreTabs = true;
  keep();
  expect(titles()).toEqual([]);
  expect(store.get("hui.session")).not.toContain("web");
});
