import { beforeEach, describe, expect, it, vi } from "vitest";

// The catalog reads the settings, appearance and terminal-image state, which talk to the Wails
// bindings. The tests only need their plain values, so the bindings are stubbed out.
vi.mock("$bindings/hui/services/index", () => ({
  SettingsService: {},
  WindowService: {},
}));
vi.mock("$bindings/hui/services", () => ({
  SettingsService: {},
  WindowService: {},
}));
vi.mock("@wailsio/runtime", () => ({ Events: { On: () => () => {}, Emit: () => {} } }));

import {
  ARTS,
  BACKDROPS,
  CURSORS,
  EDITORS,
  FITS,
  FOLLOWERS,
  FONTS,
  HOST_ROW_LABELS,
  HOST_SORT_OPTIONS,
  OPEN_WITH_OPTIONS,
  POSITION_LABELS,
  SEASON_LABELS,
  SEASONALS,
  SECTIONS,
  SETTINGS,
  SIDEBARS,
  TERMINAL_LOOKS,
  TERMINAL_TABS,
  THEMES,
  isVisible,
  matches,
  rowsIn,
  shownFor,
  type SettingDef,
} from "$lib/components/settings/catalog";
import { backgrounds, backdrops } from "$lib/appearance";
import { seasonalStyles, seasonChoices } from "$lib/season";
import { appearance } from "$lib/state/appearance.svelte";
import { settings, settingsDefaults, GLASS_MAX, HOST_ROW_FIELDS, HOST_SORTS, OPEN_WITHS, SIDEBAR_STYLES, CURSOR_STYLES, TERMINAL_STYLES, IMAGE_FITS, IMAGE_POSITIONS, fileDefaults } from "$lib/state/settings.svelte";
import { terminalImage } from "$lib/state/terminal-image.svelte";

const byId = (id: string): SettingDef => {
  const r = SETTINGS.find((x) => x.id === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
};

const values = <T extends { value: string }>(list: readonly T[]) => list.map((x) => x.value);

describe("sections", () => {
  it("has unique section ids, each with a label and a hint", () => {
    const ids = SECTIONS.map((s) => s.value);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SECTIONS) {
      expect(s.label.trim()).not.toBe("");
      expect(s.hint.trim()).not.toBe("");
    }
  });

  it("every row sits in a section that exists", () => {
    const ids = new Set(SECTIONS.map((s) => s.value));
    for (const r of SETTINGS) expect(ids.has(r.section)).toBe(true);
  });
});

describe("rows", () => {
  it("has unique ids", () => {
    const ids = SETTINGS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has unique control ids for the title's for=", () => {
    const forIds = SETTINGS.map((r) => r.forId).filter((x): x is string => !!x);
    expect(new Set(forIds).size).toBe(forIds.length);
  });

  it("every row has a title, a group, and functions for modified and reset", () => {
    for (const r of SETTINGS) {
      expect(r.title.trim(), r.id).not.toBe("");
      expect(r.group.trim(), r.id).not.toBe("");
      expect(typeof r.isModified, r.id).toBe("function");
      expect(typeof r.reset, r.id).toBe("function");
    }
  });

  it("every row id is a key of the file settings, except those kept elsewhere", () => {
    const fileKeys = new Set<string>(Object.keys(fileDefaults));
    for (const r of SETTINGS) {
      // The image has its own state, the shortcut its own file; the system keeps what starts at login.
      if (["terminalImage", "pickerShortcut", "startAtLogin"].includes(r.id)) continue;
      expect(fileKeys.has(r.id), r.id).toBe(true);
    }
  });

  it("settings in the file that have no row are only the per-host maps and the window photo", () => {
    const covered = new Set(SETTINGS.map((r) => r.id));
    const uncovered = Object.keys(fileDefaults).filter((k) => !covered.has(k));
    expect(uncovered.sort()).toEqual(["backgroundImage", "folderColor", "hostColor", "hostOpenWith", "tunnelMeta"]);
  });

  it("every dependsOn names an existing row", () => {
    const ids = new Set(SETTINGS.map((r) => r.id));
    for (const r of SETTINGS) {
      if (r.dependsOn) expect(ids.has(r.dependsOn), r.id).toBe(true);
    }
  });

  it("the rows of a section keep the catalog order", () => {
    const order = SETTINGS.map((r) => r.id);
    for (const s of SECTIONS) {
      const ids = rowsIn(s.value).map((r) => r.id);
      const positions = ids.map((id) => order.indexOf(id));
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    }
  });

  it("every terminal row sits in a tab that exists, and no other row has one", () => {
    const tabs = values(TERMINAL_TABS);
    for (const r of SETTINGS) {
      if (r.section === "terminal") expect(tabs, r.id).toContain(r.tab);
      else expect(r.tab, r.id).toBeUndefined();
    }
    for (const t of tabs) expect(rowsIn("terminal").some((r) => r.tab === t), t).toBe(true);
  });

  it("rowsIn returns only the rows of that section", () => {
    expect(rowsIn("server").map((r) => r.id)).toEqual(["editor", "followCommand", "serverPulse"]);
    expect(rowsIn("keyboard")).toEqual([]);
  });
});

describe("isModified and reset", () => {
  beforeEach(() => {
    settings.set(structuredClone(settingsDefaults) as never);
    appearance.set({ background: "aurora", seeThrough: false, seeThroughAmount: 0, backdrop: "blur" } as never);
  });

  it("a plain row is unmodified at the default and modified after a change, and reset restores the default", () => {
    const row = byId("fontSize");
    expect(row.isModified()).toBe(false);
    settings.fontSize = 20;
    expect(row.isModified()).toBe(true);
    row.reset();
    expect(settings.fontSize).toBe(settingsDefaults.fontSize);
    expect(row.isModified()).toBe(false);
  });

  it("reset of a plain row does not touch the other settings", () => {
    settings.fontSize = 20;
    settings.scrollback = 2000;
    byId("fontSize").reset();
    expect(settings.scrollback).toBe(2000);
  });

  it("an appearance row follows the appearance state", () => {
    const row = byId("background");
    expect(row.isModified()).toBe(false);
    appearance.set({ background: "dusk" });
    expect(row.isModified()).toBe(true);
    row.reset();
    expect(appearance.background).toBe("aurora");
    expect(row.isModified()).toBe(false);
  });

  it("the background image row is modified when a terminal image is loaded", () => {
    const row = byId("terminalImage");
    expect(row.isModified()).toBe(false);
    terminalImage.image = "data:image/png;base64,iVBORw0KGgo=";
    expect(row.isModified()).toBe(true);
    terminalImage.image = "";
  });
});

describe("visibility and dependencies", () => {
  beforeEach(() => {
    settings.terminalStyle = "dark";
    terminalImage.image = "";
  });

  it("a row without visible always shows", () => {
    expect(isVisible(byId("fontSize"))).toBe(true);
  });

  it("the glass transparency row shows only in the glass style", () => {
    const row = byId("glassTransparency");
    expect(isVisible(row)).toBe(false);
    settings.terminalStyle = "glass";
    expect(isVisible(row)).toBe(true);
  });

  it("the season can be picked only while the seasonal touches are on", () => {
    expect(isVisible(byId("season"))).toBe(true);
    settings.seasonal = "off";
    expect(isVisible(byId("season"))).toBe(false);
    expect(shownFor(byId("season"))?.id).toBe("seasonal");
    settings.seasonal = settingsDefaults.seasonal;
  });

  it("shownFor returns the row itself when it applies", () => {
    settings.terminalStyle = "glass";
    expect(shownFor(byId("glassTransparency"))?.id).toBe("glassTransparency");
  });

  it("shownFor falls back to the parent row when a child is hidden", () => {
    settings.terminalStyle = "dark";
    expect(shownFor(byId("glassTransparency"))?.id).toBe("terminalStyle");
  });

  it("shownFor returns nothing when the child and its parent are both hidden", () => {
    // The see-through rows need a desktop that can show through, which this test host is not.
    expect(isVisible(byId("seeThrough"))).toBe(false);
    expect(shownFor(byId("seeThroughAmount"))).toBeUndefined();
    expect(shownFor(byId("backdrop"))).toBeUndefined();
  });

  it("image rows show only while a terminal image is set", () => {
    expect(isVisible(byId("imageFit"))).toBe(false);
    terminalImage.image = "data:image/png;base64,iVBORw0KGgo=";
    expect(isVisible(byId("imageFit"))).toBe(true);
    expect(isVisible(byId("imagePosition"))).toBe(true);
    expect(shownFor(byId("imageOpacity"))?.id).toBe("imageOpacity");
    terminalImage.image = "";
    expect(shownFor(byId("imageOpacity"))?.id).toBe("terminalImage");
  });
});

describe("matches", () => {
  it("matches a case-insensitive substring of the title or the hint", () => {
    const row = byId("vimMode");
    expect(matches(row, "vim")).toBe(true);
    expect(matches(row, "ctrl+d")).toBe(true);
    expect(matches(row, "VIM")).toBe(false);
    expect(matches(row, "needle-not-here")).toBe(false);
  });

  it("a row without a hint matches on the title only", () => {
    const row = byId("fontSize");
    expect(row.hint).toBeUndefined();
    expect(matches(row, "font size")).toBe(true);
    expect(matches(row, "zzzz")).toBe(false);
  });
});

describe("choice lists agree with the settings schema", () => {
  it("the theme and terminal look options are the schema's values", () => {
    expect(values(THEMES)).toEqual(["dark", "light", "os2"]);
    expect(values(TERMINAL_LOOKS).sort()).toEqual([...TERMINAL_STYLES].sort());
  });

  it("the sidebar, sort and open-with options are the schema's values", () => {
    expect(values(SIDEBARS).sort()).toEqual([...SIDEBAR_STYLES].sort());
    expect(values(HOST_SORT_OPTIONS).sort()).toEqual([...HOST_SORTS].sort());
    expect(values(OPEN_WITH_OPTIONS).sort()).toEqual([...OPEN_WITHS].sort());
  });

  it("the host row labels cover every host row field", () => {
    expect(Object.keys(HOST_ROW_LABELS).sort()).toEqual([...HOST_ROW_FIELDS].sort());
  });

  it("the cursor, fit and position choices cover the schema", () => {
    expect(values(CURSORS).sort()).toEqual([...CURSOR_STYLES].sort());
    expect(values(FITS).sort()).toEqual([...IMAGE_FITS].sort());
    expect(Object.keys(POSITION_LABELS).sort()).toEqual([...IMAGE_POSITIONS].sort());
  });

  it("the seasonal styles and season labels cover every choice", () => {
    expect(values(SEASONALS)).toEqual([...seasonalStyles]);
    expect(Object.keys(SEASON_LABELS).sort()).toEqual([...seasonChoices].sort());
  });

  it("the backdrop and art choices are the appearance lists", () => {
    expect(values(BACKDROPS).sort()).toEqual([...backdrops].sort());
    const artValues = values(ARTS).sort();
    expect(artValues).toEqual(backgrounds.filter((b) => b !== "none" && b !== "custom").sort());
  });

  it("every choice list has unique values and labels", () => {
    for (const list of [ARTS, SIDEBARS, HOST_SORT_OPTIONS, OPEN_WITH_OPTIONS, BACKDROPS, CURSORS, FITS, TERMINAL_LOOKS, THEMES]) {
      const v = list.map((x) => x.value);
      expect(new Set(v).size).toBe(v.length);
      const labels = list.map((x) => x.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it("the default of each choice setting is one of its options", () => {
    expect(values(SIDEBARS)).toContain(settingsDefaults.sidebarStyle);
    expect(values(HOST_SORT_OPTIONS)).toContain(settingsDefaults.hostSort);
    expect(values(OPEN_WITH_OPTIONS)).toContain(settingsDefaults.openWith);
    expect(values(TERMINAL_LOOKS)).toContain(settingsDefaults.terminalStyle);
    expect(values(CURSORS)).toContain(settingsDefaults.cursorStyle);
    expect(values(FITS)).toContain(settingsDefaults.imageFit);
    expect(Object.keys(POSITION_LABELS)).toContain(settingsDefaults.imagePosition);
    expect(Object.keys(HOST_ROW_LABELS)).toContain(settingsDefaults.hostRowSide);
    expect(Object.keys(HOST_ROW_LABELS)).toContain(settingsDefaults.hostRowSecond);
  });

  it("the editor and follow-command suggestions include the defaults", () => {
    expect(values(EDITORS)).toContain(settingsDefaults.editor);
    expect(values(FOLLOWERS)).toContain(settingsDefaults.followCommand);
  });

  it("the font suggestions have no duplicates and start with the bundled font", () => {
    const v = values(FONTS);
    expect(new Set(v).size).toBe(v.length);
    expect(v[0]).toBe("Atkinson Hyperlegible Mono");
  });

  it("the editor and follower suggestions have no duplicates", () => {
    for (const list of [EDITORS, FOLLOWERS]) {
      const v = values(list);
      expect(new Set(v).size).toBe(v.length);
    }
  });

  it("the glass transparency row's range matches the schema's maximum", () => {
    expect(GLASS_MAX).toBe(90);
    expect(settingsDefaults.glassTransparency).toBeLessThanOrEqual(GLASS_MAX);
  });
});
