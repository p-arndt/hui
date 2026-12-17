import { describe, expect, it, vi } from "vitest";
import {
  CURSOR_STYLES,
  GLASS_MAX,
  HOST_ROW_FIELDS,
  HOST_SORTS,
  IMAGE_DATA_URL,
  IMAGE_FITS,
  IMAGE_POSITIONS,
  OPEN_WITHS,
  SETTING_KEYS,
  SIDEBAR_STYLES,
  TAB_COLORS,
  TERMINAL_STYLES,
  THEMES,
  cleanFontName,
  fileDefaults,
  legacyRaw,
  parseSettingsFile,
  serializeSettingsFile,
  settingsDefaults,
  tunnelKey,
  validateFileValues,
  type FileSettings,
} from "$lib/settings-file";

const withDefaults = (patch: Partial<FileSettings>): FileSettings => ({ ...fileDefaults, ...patch });

describe("defaults and schema lists", () => {
  it("the file defaults are the settings defaults without shortcuts, plus the appearance and image keys", () => {
    const { shortcuts, ...plain } = settingsDefaults;
    expect(shortcuts).toEqual({});
    expect(fileDefaults).toMatchObject(plain);
    expect(fileDefaults.background).toBe("aurora");
    expect(fileDefaults.seeThrough).toBe(false);
    expect(fileDefaults.seeThroughAmount).toBeTypeOf("number");
    expect(fileDefaults.backdrop).toBe("blur");
    expect(fileDefaults.backgroundImage).toBe("");
    expect(fileDefaults.terminalImage).toBe("");
  });

  it("SETTING_KEYS lists every plain setting and never shortcuts", () => {
    expect(SETTING_KEYS).not.toContain("shortcuts");
    expect(new Set(SETTING_KEYS).size).toBe(SETTING_KEYS.length);
    expect([...SETTING_KEYS].sort()).toEqual(Object.keys(settingsDefaults).filter((k) => k !== "shortcuts").sort());
  });

  it("every enum default is one of its allowed values", () => {
    expect(CURSOR_STYLES).toContain(settingsDefaults.cursorStyle);
    expect(TERMINAL_STYLES).toContain(settingsDefaults.terminalStyle);
    expect(THEMES).toContain(settingsDefaults.theme);
    expect(SIDEBAR_STYLES).toContain(settingsDefaults.sidebarStyle);
    expect(HOST_ROW_FIELDS).toContain(settingsDefaults.hostRowSide);
    expect(HOST_ROW_FIELDS).toContain(settingsDefaults.hostRowSecond);
    expect(HOST_SORTS).toContain(settingsDefaults.hostSort);
    expect(OPEN_WITHS).toContain(settingsDefaults.openWith);
    expect(IMAGE_FITS).toContain(settingsDefaults.imageFit);
    expect(IMAGE_POSITIONS).toContain(settingsDefaults.imagePosition);
  });

  it("the enum lists have no duplicates", () => {
    for (const list of [CURSOR_STYLES, TERMINAL_STYLES, SIDEBAR_STYLES, HOST_ROW_FIELDS, HOST_SORTS, OPEN_WITHS, TAB_COLORS, IMAGE_FITS, IMAGE_POSITIONS]) {
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it("the defaults sit inside their numeric ranges", () => {
    expect(settingsDefaults.fontSize).toBeGreaterThanOrEqual(9);
    expect(settingsDefaults.fontSize).toBeLessThanOrEqual(24);
    expect(settingsDefaults.glassTransparency).toBeLessThanOrEqual(GLASS_MAX);
    expect(settingsDefaults.lineHeight).toBeGreaterThanOrEqual(1);
    expect(settingsDefaults.lineHeight).toBeLessThanOrEqual(2);
    expect(settingsDefaults.scrollSpeed).toBeGreaterThanOrEqual(0.25);
    expect(settingsDefaults.scrollSpeed).toBeLessThanOrEqual(5);
  });
});

describe("parseSettingsFile", () => {
  it("treats an empty or blank file as no values and no problems", () => {
    expect(parseSettingsFile("")).toEqual({ values: {}, problems: [] });
    expect(parseSettingsFile("  \n\t ")).toEqual({ values: {}, problems: [] });
  });

  it("returns null values when the text is not JSON", () => {
    const r = parseSettingsFile("{ fontSize: 14 ");
    expect(r.values).toBeNull();
    expect(r.problems[0]).toMatch(/^Not valid JSON/);
  });

  it("rejects a top-level array, string or null", () => {
    for (const text of ["[1,2]", '"hi"', "null", "42"]) {
      const r = parseSettingsFile(text);
      expect(r.values).toBeNull();
      expect(r.problems).toHaveLength(1);
    }
  });

  it("reads valid values of each type", () => {
    const r = parseSettingsFile(
      JSON.stringify({ fontSize: 14, cursorStyle: "bar", cursorBlink: false, editor: "nvim", theme: "light", lineHeight: 1.5 }),
    );
    expect(r.problems).toEqual([]);
    expect(r.values).toEqual({ fontSize: 14, cursorStyle: "bar", cursorBlink: false, editor: "nvim", theme: "light", lineHeight: 1.5 });
  });

  it("accepts comments, block comments and trailing commas (JSONC)", () => {
    const text = `// settings.json
{
  /* the font */
  "fontSize": 15, // bigger
  "cursorBlink": false,
}`;
    const r = parseSettingsFile(text);
    expect(r.problems).toEqual([]);
    expect(r.values).toEqual({ fontSize: 15, cursorBlink: false });
  });

  it("does not treat // inside a string as a comment", () => {
    const r = parseSettingsFile('{"followCommand": "tail -f http://example.test/x"}');
    expect(r.values).toEqual({ followCommand: "tail -f http://example.test/x" });
  });

  it("keeps string contents that look like a trailing comma", () => {
    // stripJsonComments removes trailing commas with a regex that does not know about strings.
    const r = parseSettingsFile('{"editor": "vim ,}"}');
    expect(r.values).toEqual({ editor: "vim ,}" });
  });

  it("drops numbers outside their range and reports them, keeping the rest of the file", () => {
    const r = parseSettingsFile('{"fontSize": 99, "cursorStyle": "bar"}');
    expect(r.values).toEqual({ cursorStyle: "bar" });
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatch(/^fontSize: 99 is out of range/);
  });

  it("accepts the bounds of a range and rejects one step beyond", () => {
    expect(validateFileValues({ fontSize: 9 }).values!.fontSize).toBe(9);
    expect(validateFileValues({ fontSize: 24 }).values!.fontSize).toBe(24);
    expect(validateFileValues({ fontSize: 8 }).values!.fontSize).toBeUndefined();
    expect(validateFileValues({ fontSize: 25 }).values!.fontSize).toBeUndefined();
    expect(validateFileValues({ lineHeight: 2.5 }).problems).toHaveLength(1);
    expect(validateFileValues({ scrollSpeed: 0.1 }).problems).toHaveLength(1);
    expect(validateFileValues({ scrollSpeed: 5 }).values!.scrollSpeed).toBe(5);
  });

  it("rounds whole-number settings before the range check", () => {
    expect(validateFileValues({ scrollback: 1000.4 }).values!.scrollback).toBe(1000);
    expect(validateFileValues({ scrollback: 499.6 }).values!.scrollback).toBe(500);
    expect(validateFileValues({ scrollback: 499 }).problems).toHaveLength(1);
    expect(validateFileValues({ glassTransparency: GLASS_MAX + 1 }).problems).toHaveLength(1);
  });

  it("reports a wrong type for a number and a boolean", () => {
    const r = validateFileValues({ fontSize: "14", cursorBlink: "yes" });
    expect(r.values).toEqual({});
    expect(r.problems).toEqual(["fontSize: expected a number", "cursorBlink: expected true or false"]);
  });

  it("rejects non-finite numbers, which JSON cannot express anyway", () => {
    expect(validateFileValues({ fontSize: Infinity }).problems).toHaveLength(1);
  });

  it("accepts only the listed words for enum settings", () => {
    const bad = validateFileValues({ cursorStyle: "beam" });
    expect(bad.values!.cursorStyle).toBeUndefined();
    expect(bad.problems[0]).toContain('expected one of "block", "bar", "underline"');
    expect(validateFileValues({ theme: "Dark" }).problems).toHaveLength(1);
    expect(validateFileValues({ hostSort: 1 }).problems).toHaveLength(1);
  });

  it("rejects blank text for text settings", () => {
    expect(validateFileValues({ editor: "   " }).problems).toEqual(["editor: expected some text"]);
    expect(validateFileValues({ followCommand: 3 }).problems).toEqual(["followCommand: expected some text"]);
    expect(validateFileValues({ editor: "nvim -p" }).values!.editor).toBe("nvim -p");
  });

  it("reports unknown keys and ignores $schema and // notes", () => {
    const r = validateFileValues({ $schema: "x", "// note": "hi", fontSizee: 14, fontSize: 12 });
    expect(r.values).toEqual({ fontSize: 12 });
    expect(r.problems).toEqual(["fontSizee: no such setting"]);
  });

  it("does not accept inherited object keys as settings", () => {
    expect(validateFileValues({ toString: "x" }).problems).toEqual(["toString: no such setting"]);
    expect(validateFileValues({ constructor: "x" }).problems).toEqual(["constructor: no such setting"]);
  });

  it("points shortcuts at keybindings.json instead of storing them", () => {
    const r = validateFileValues({ shortcuts: { "tab.new": { keys: ["ctrl+t"] } } });
    expect(r.values).toEqual({});
    expect(r.problems).toEqual(["shortcuts: these belong in keybindings.json"]);
  });

  it("fontFamily strips CSS-breaking characters and caps the length", () => {
    expect(cleanFontName(` "Fira Code"; {x} `)).toBe("Fira Code x");
    expect(cleanFontName("a".repeat(100))).toHaveLength(64);
    expect(validateFileValues({ fontFamily: "'Hack', monospace" }).values!.fontFamily).toBe("Hack monospace");
    expect(validateFileValues({ fontFamily: "" }).values!.fontFamily).toBe("");
    expect(validateFileValues({ fontFamily: 5 }).problems).toEqual(["fontFamily: expected text"]);
  });

  it("image names must be bare file names", () => {
    expect(validateFileValues({ backgroundImage: "" }).values!.backgroundImage).toBe("");
    expect(validateFileValues({ terminalImage: "3f2a.webp" }).values!.terminalImage).toBe("3f2a.webp");
    for (const bad of ["../secret.png", "C:\\x.png", "dir/x.png", ".hidden", "a b.png"]) {
      expect(validateFileValues({ terminalImage: bad }).problems).toHaveLength(1);
    }
    expect(validateFileValues({ backgroundImage: 4 }).problems).toHaveLength(1);
  });

  it("needs a background image for the custom background, and falls back to the default without one", () => {
    const none = validateFileValues({ background: "custom" });
    expect(none.values).not.toHaveProperty("background");
    expect(none.problems[0]).toMatch(/^background: "custom" needs a backgroundImage/);

    const withImage = validateFileValues({ background: "custom", backgroundImage: "p.png" });
    expect(withImage.values).toEqual({ background: "custom", backgroundImage: "p.png" });
    expect(withImage.problems).toEqual([]);
  });

  it("rejects an unknown background", () => {
    expect(validateFileValues({ background: "desktop" }).problems).toHaveLength(1);
  });
});

describe("per-host and per-folder maps", () => {
  it("hostOpenWith keeps the valid entries and reports the rest", () => {
    const r = validateFileValues({ hostOpenWith: { prod: "files", db: "shell", web: "ssh" } });
    expect(r.values!.hostOpenWith).toEqual({ prod: "files", db: "shell" });
    expect(r.problems).toEqual(['hostOpenWith.web: expected "shell" or "files"']);
  });

  it("hostOpenWith must be an object", () => {
    expect(validateFileValues({ hostOpenWith: ["files"] }).problems).toHaveLength(1);
    expect(validateFileValues({ hostOpenWith: null }).problems).toHaveLength(1);
  });

  it("hostColor and folderColor keep known colours and report the rest", () => {
    const host = validateFileValues({ hostColor: { prod: "red", staging: "mauve" } });
    expect(host.values!.hostColor).toEqual({ prod: "red" });
    expect(host.problems[0]).toMatch(/^hostColor\.staging: expected one of/);

    const folder = validateFileValues({ folderColor: { work: "blue", home: "" } });
    expect(folder.values!.folderColor).toEqual({ work: "blue" });
    expect(folder.problems[0]).toMatch(/^folderColor\.home:/);
  });

  it("colour maps must be objects, not arrays", () => {
    expect(validateFileValues({ hostColor: ["red"] }).problems).toHaveLength(1);
    expect(validateFileValues({ folderColor: "red" }).problems).toHaveLength(1);
  });

  it("tunnelMeta trims names and keeps only entries with a name or autoStart", () => {
    const r = validateFileValues({
      tunnelMeta: {
        db: {
          "local:127.0.0.1:5433": { name: "  Postgres  ", autoStart: true },
          "local:127.0.0.1:6379": { name: "" },
          "remote:0.0.0.0:8080": { autoStart: false },
          "local:127.0.0.1:9000": { name: "Metrics" },
        },
      },
    });
    expect(r.problems).toEqual([]);
    expect(r.values!.tunnelMeta).toEqual({
      db: {
        "local:127.0.0.1:5433": { name: "Postgres", autoStart: true },
        "local:127.0.0.1:9000": { name: "Metrics" },
      },
    });
  });

  it("tunnelMeta reports bad shapes and bad field types", () => {
    const r = validateFileValues({
      tunnelMeta: {
        db: "oops",
        web: { "local:127.0.0.1:80": "x" },
        api: { "local:127.0.0.1:81": { name: 7, autoStart: "yes" } },
      },
    });
    expect(r.problems).toEqual([
      "tunnelMeta.db: expected an object",
      "tunnelMeta.web.local:127.0.0.1:80: expected an object",
      "tunnelMeta.api.local:127.0.0.1:81.name: expected text",
      "tunnelMeta.api.local:127.0.0.1:81.autoStart: expected true or false",
    ]);
    expect(r.values!.tunnelMeta).toEqual({});
  });

  it("tunnelMeta must be an object at the top", () => {
    expect(validateFileValues({ tunnelMeta: [] }).problems).toHaveLength(1);
  });

  it("tunnelKey joins kind, bind host and bind port", () => {
    expect(tunnelKey({ kind: "local", bindHost: "127.0.0.1", bindPort: 5433 })).toBe("local:127.0.0.1:5433");
    expect(tunnelKey({ kind: "remote", bindHost: "0.0.0.0", bindPort: 8080 })).not.toBe(
      tunnelKey({ kind: "local", bindHost: "0.0.0.0", bindPort: 8080 }),
    );
  });
});

describe("seeThrough depends on the platform", () => {
  it("is dropped without a desktop that can show through (the test host is not Windows or macOS)", () => {
    const r = validateFileValues({ seeThrough: true });
    expect(r.values!.seeThrough).toBe(false);
  });

  it("is kept on Windows, and the amount is range-checked", async () => {
    vi.resetModules();
    vi.stubGlobal("navigator", { userAgent: "Windows NT 10.0" });
    try {
      const mod = await import("$lib/settings-file");
      expect(mod.validateFileValues({ seeThrough: true }).values!.seeThrough).toBe(true);
      expect(mod.validateFileValues({ seeThroughAmount: 101 }).problems).toHaveLength(1);
      expect(mod.validateFileValues({ backdrop: "acrylic" }).values!.backdrop).toBe("acrylic");
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});

describe("IMAGE_DATA_URL", () => {
  it("accepts base64 data URLs of PNG, JPEG and WebP only", () => {
    expect(IMAGE_DATA_URL.test("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(IMAGE_DATA_URL.test("data:image/jpeg;base64,/9j/4AAQ")).toBe(true);
    expect(IMAGE_DATA_URL.test("data:image/webp;base64,UklGRg==")).toBe(true);
    expect(IMAGE_DATA_URL.test("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(IMAGE_DATA_URL.test("data:image/png;base64,ab cd")).toBe(false);
    expect(IMAGE_DATA_URL.test("https://example.test/a.png")).toBe(false);
  });
});

describe("serializeSettingsFile", () => {
  it("writes an empty object when everything is at its default", () => {
    expect(serializeSettingsFile(fileDefaults)).toBe("{}\n");
  });

  it("writes only what differs from the defaults, in the schema's order, with a final newline", () => {
    const text = serializeSettingsFile(withDefaults({ scrollback: 2000, fontSize: 16, cursorStyle: "bar" }));
    expect(text.endsWith("\n")).toBe(true);
    expect(Object.keys(JSON.parse(text))).toEqual(["fontSize", "cursorStyle", "scrollback"]);
    expect(text).toContain('  "fontSize": 16');
  });

  it("does not write shortcuts", () => {
    const text = serializeSettingsFile({ ...fileDefaults, shortcuts: { x: { keys: ["a"] } } } as unknown as FileSettings);
    expect(text).not.toContain("shortcuts");
  });

  it("round-trips: what is written reads back to the same values with no problems", () => {
    const values = withDefaults({
      fontSize: 16,
      cursorStyle: "underline",
      cursorBlink: false,
      editor: "nvim -p",
      terminalStyle: "glass",
      glassTransparency: 40,
      fontFamily: "Fira Code",
      imageFit: "tile",
      imagePosition: "left",
      scrollSpeed: 2.5,
      background: "custom",
      backgroundImage: "photo.webp",
      terminalImage: "3f2a.png",
      hostOpenWith: { db: "files" },
      hostColor: { prod: "red", stage: "green" },
      folderColor: { work: "blue" },
      tunnelMeta: { db: { "local:127.0.0.1:5433": { name: "Postgres", autoStart: true } } },
    });
    const parsed = parseSettingsFile(serializeSettingsFile(values));
    expect(parsed.problems).toEqual([]);
    expect(parsed.values).toEqual(
      Object.fromEntries(Object.entries(values).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(fileDefaults[k as keyof FileSettings]))),
    );
  });

  it("round-trips the defaults through a serialised empty file", () => {
    expect(parseSettingsFile(serializeSettingsFile(fileDefaults))).toEqual({ values: {}, problems: [] });
  });
});

describe("legacyRaw", () => {
  it("drops the keys that moved elsewhere and keeps the rest", () => {
    const raw = legacyRaw(
      { shortcuts: { x: {} }, leaderKey: "ctrl+a", vimKeys: true, editorVim: true, fontSize: 14, image: "data:x" },
      {},
    );
    expect(raw).toEqual({ fontSize: 14, image: "data:x", vimMode: true });
  });

  it("turns the two old vim switches into vimMode, off when either was turned off", () => {
    expect(legacyRaw({ vimKeys: true, editorVim: true }, {}).vimMode).toBe(true);
    expect(legacyRaw({ vimKeys: false, editorVim: true }, {}).vimMode).toBe(false);
    expect(legacyRaw({ vimKeys: true, editorVim: false }, {}).vimMode).toBe(false);
    expect(legacyRaw({ editorVim: false }, {}).vimMode).toBe(false);
  });

  it("an explicit vimMode wins over the old switches", () => {
    expect(legacyRaw({ vimMode: false, vimKeys: true, editorVim: true }, {}).vimMode).toBe(false);
  });

  it("takes no vimMode when the old switches are absent", () => {
    expect(legacyRaw({ fontSize: 12 }, {})).not.toHaveProperty("vimMode");
  });

  it("moves the appearance keys across but not the photo", () => {
    const raw = legacyRaw({}, { background: "dusk", seeThrough: true, seeThroughAmount: 30, backdrop: "clear", image: "data:x" });
    expect(raw).toEqual({ background: "dusk", seeThrough: true, seeThroughAmount: 30, backdrop: "clear" });
  });

  it("turns the old desktop background into the see-through switch", () => {
    const raw = legacyRaw({}, { background: "desktop" });
    expect(raw).not.toHaveProperty("background");
    expect(raw.seeThrough).toBe(true);
  });

  it("its output validates cleanly", () => {
    const raw = legacyRaw({ shortcuts: {}, vimKeys: false, fontSize: 14 }, { background: "aurora" });
    const r = validateFileValues(raw);
    expect(r.problems).toEqual([]);
    expect(r.values).toMatchObject({ fontSize: 14, vimMode: false, background: "aurora" });
  });
});
