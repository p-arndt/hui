// settings.json, the file behind the settings that are not shortcuts: the Settings state, the window's
// appearance and the two images. The file is the source of truth. The states tell this object when
// they change, and it writes the file a moment later; a hand edit is read back while hui runs; a file
// that cannot be parsed keeps the last good values and is never written over. On first start it takes
// over what an older hui kept in localStorage.
import { SettingsService } from "$bindings/hui/services/index";
import type { SettingsFile } from "$bindings/hui/services/models";
import { onSettings } from "$lib/events";
import {
  fileDefaults,
  IMAGE_DATA_URL,
  legacyRaw,
  parseSettingsFile,
  serializeSettingsFile,
  validateFileValues,
  type FileSettings,
} from "$lib/settings-file";
import { appearance } from "$lib/state/appearance.svelte";
import { settings } from "$lib/state/settings.svelte";
import { terminalImage } from "$lib/state/terminal-image.svelte";

const LEGACY_SETTINGS = "hui.settings";
const LEGACY_APPEARANCE = "hui.appearance";
const LEGACY_TERMINAL_IMAGE = "hui.terminalImage";
/** Images a migration already copied, by slot: a retry after a failed write reuses them instead of copying again. */
const MIGRATED_IMAGES = "hui.migratedImages";
/** Pause after the last change before the file is written, so a slider drag writes once. */
const SAVE_DELAY_MS = 300;
/** The longest the app waits for settings.json before it shows with the defaults. */
const WAIT_MS = 3000;
const BROKEN = "settings.json cannot be read, so changes are not saved until it is fixed.";

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The JSON object stored under key, or null when there is none or it is not an object. */
function objectOf(text: string | null): Record<string, unknown> | null {
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Removes the old settings from localStorage, keeping the shortcuts keybindings.json still takes over. */
function dropLegacySettings(): void {
  try {
    const old = objectOf(readStorage(LEGACY_SETTINGS)) ?? {};
    const kept: Record<string, unknown> = {};
    for (const key of ["shortcuts", "leaderKey"]) if (key in old) kept[key] = old[key];
    if (Object.keys(kept).length) localStorage.setItem(LEGACY_SETTINGS, JSON.stringify(kept));
    else localStorage.removeItem(LEGACY_SETTINGS);
    localStorage.removeItem(LEGACY_APPEARANCE);
    localStorage.removeItem(LEGACY_TERMINAL_IMAGE);
    localStorage.removeItem(MIGRATED_IMAGES);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

class SettingsFileState {
  /** Where settings.json lives, for the dialog to show. */
  path = $state("");
  /** What the last read could not use, one line each. */
  problems = $state<string[]>([]);
  /** Set when a write failed, or while the file cannot be read. */
  error = $state("");
  /** The file's text as last read or written, for the JSON view. */
  content = $state("");
  /** False until the file is read, or the wait ran out; the app shows nothing before, so no frame has the defaults. */
  ready = $state(false);
  /** The settings are the file's: until then restoreTabs being off only means that it is not known yet. */
  loaded = $state(false);
  /** The file holds text that cannot be parsed: hui keeps the last good values and writes nothing. */
  #broken = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** The write in flight: writes run one after another, so an older one can never land last. */
  #queue: Promise<unknown> = Promise.resolve();

  async init(): Promise<void> {
    settings.onChange = () => this.schedule();
    appearance.onChange = () => this.schedule();
    terminalImage.onChange = () => this.schedule();
    onSettings((f) => void this.apply(f));
    window.addEventListener("pagehide", () => {
      if (this.#timer !== undefined) void this.flush();
    });
    const load = this.load();
    await Promise.race([load, new Promise<void>((done) => setTimeout(done, WAIT_MS))]);
    this.ready = true;
  }

  private async load(): Promise<void> {
    try {
      const f = await SettingsService.Read();
      this.path = f.path;
      if (f.exists) await this.apply(f);
      else await this.migrate();
      if (!this.#broken) this.loaded = true;
    } catch (e) {
      this.error = `Could not read settings.json: ${e}`;
    }
  }

  /** Takes the file's content as the settings, unless it cannot be parsed at all. */
  async apply(f: SettingsFile): Promise<void> {
    this.path = f.path || this.path;
    const text = f.exists ? f.content : "";
    // Our own writes come back as events; a text we already hold changes nothing, and applying it
    // now would undo a change the user has not been written yet.
    if (text === this.content) return;
    this.content = text;
    const parsed = parseSettingsFile(text);
    this.problems = parsed.problems;
    this.#broken = parsed.values === null;
    if (!parsed.values) {
      this.error = BROKEN;
      return;
    }
    this.error = "";
    this.loaded = true;
    await this.adopt({ ...fileDefaults, ...parsed.values });
  }

  private async adopt(full: FileSettings, urls?: { background: string; terminal: string }): Promise<void> {
    settings.adopt(full);
    appearance.adopt(full);
    await Promise.all([
      appearance.adoptImage(full.backgroundImage, urls?.background),
      terminalImage.adoptImage(full.terminalImage, urls?.terminal),
    ]);
  }

  /** Writes settings.json a moment after the last change. */
  private schedule(): void {
    if (this.#broken) {
      this.error = BROKEN;
      return;
    }
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  private async flush(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#broken) return;
    const text = serializeSettingsFile(this.collect());
    if (text !== this.content) await this.put(text);
  }

  /** Writes text to settings.json (atomically, in the service). Returns whether it was written. */
  private async put(text: string): Promise<boolean> {
    const before = this.content;
    // Set first: the event for this write then finds the text it already holds.
    this.content = text;
    try {
      await this.write(text);
    } catch (e) {
      this.content = before;
      this.error = `Could not save settings.json: ${e}`;
      return false;
    }
    this.error = "";
    this.loaded = true;
    // Written from the settings themselves, so the file is valid and the old complaints are moot.
    this.problems = [];
    return true;
  }

  /** Queues a write of settings.json behind the one in flight. */
  private write(text: string): Promise<void> {
    const next = this.#queue.then(() => SettingsService.Write(text));
    this.#queue = next.catch(() => {});
    return next;
  }

  private collect(): FileSettings {
    return {
      ...settings.fileValues(),
      background: appearance.background,
      seeThrough: appearance.seeThrough,
      seeThroughAmount: appearance.seeThroughAmount,
      backdrop: appearance.backdrop,
      backgroundImage: appearance.imageName,
      terminalImage: terminalImage.imageName,
    };
  }

  /**
   * First start with settings.json: carries over what an older hui kept in localStorage, images
   * included (SET-70, SET-71). The old copies go only once the file and the images are written.
   */
  private async migrate(): Promise<void> {
    const old = objectOf(readStorage(LEGACY_SETTINGS));
    const oldAppearance = objectOf(readStorage(LEGACY_APPEARANCE));
    const oldImage = readStorage(LEGACY_TERMINAL_IMAGE);
    if (!old && !oldAppearance && !oldImage) return;

    let imageError = "";
    const copied = objectOf(readStorage(MIGRATED_IMAGES)) ?? {};
    const save = async (slot: string, url: string): Promise<string> => {
      if (!IMAGE_DATA_URL.test(url)) return "";
      const earlier = copied[slot];
      if (typeof earlier === "string" && earlier) {
        try {
          await SettingsService.LoadImage(earlier);
          return earlier;
        } catch {
          // Gone since: copy it again.
        }
      }
      try {
        const name = await SettingsService.SaveImage(url);
        copied[slot] = name;
        try {
          localStorage.setItem(MIGRATED_IMAGES, JSON.stringify(copied));
        } catch {
          // Unrecorded: a retry copies it once more, nothing worse.
        }
        return name;
      } catch (e) {
        imageError = `Could not move an image into the images folder: ${e}`;
        return "";
      }
    };
    const photo = typeof oldAppearance?.image === "string" ? oldAppearance.image : "";
    const photoName = await save("photo", photo);
    const terminal = oldImage ?? "";
    const terminalName = await save("terminal", terminal);

    const parsed = validateFileValues({
      ...legacyRaw(old ?? {}, oldAppearance ?? {}),
      backgroundImage: photoName,
      terminalImage: terminalName,
    });
    await this.adopt(
      { ...fileDefaults, ...parsed.values },
      { background: photoName ? photo : "", terminal: terminalName ? terminal : "" },
    );
    const written = await this.put(serializeSettingsFile(this.collect()));
    this.problems = parsed.problems;
    // Not written: localStorage stays, and the next start retries with the images copied now.
    if (!written) return;
    if (imageError) this.error = imageError;
    else dropLegacySettings();
  }

  /** The text for the JSON view: the file, or the current settings when there is no file yet. */
  get text(): string {
    const blank = !this.content.trim() || this.content.trim() === "{}";
    return !blank ? this.content : serializeSettingsFile(this.collect());
  }

  /**
   * Saves text typed in the JSON view, as is, even when it does not parse: like any editor, the file
   * holds what was typed, and the problems list says what does not apply yet.
   */
  async saveText(text: string): Promise<void> {
    try {
      await this.write(text);
      this.error = "";
    } catch (e) {
      this.error = `Could not save settings.json: ${e}`;
      throw e;
    }
    await this.apply({ path: this.path, exists: true, content: text });
  }

  /** Opens the file in the system's editor, writing the current settings first if it is new. */
  async open(): Promise<void> {
    try {
      await SettingsService.Open(this.text);
    } catch (e) {
      this.error = `Could not open settings.json: ${e}`;
    }
  }
}

export const settingsFile = new SettingsFileState();
