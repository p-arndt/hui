// keybindings.json ⇄ settings.shortcuts. The file is the source of truth: Settings writes it,
// a hand edit is read back while hui runs (KeybindingsService polls it), and a broken edit keeps
// the last good bindings and says why in Settings instead of dropping them all.
import { KeybindingsService } from "$bindings/hui/services/index";
import type { KeybindingsFile } from "$bindings/hui/services/models";
import { onKeybindings } from "$lib/events";
import { keys, LEADER_ID } from "$lib/keys.svelte";
import { parseKeybindings, serializeKeybindings } from "$lib/keybindings-file";
import { clearLegacyShortcuts, legacyShortcuts, settings, type ShortcutOverrides } from "$lib/state/settings.svelte";

class KeybindingsState {
  /** Where the file lives, for Settings to show. */
  path = $state("");
  /** What the last read of the file could not use. */
  problems = $state<string[]>([]);
  /** Set when writing the file failed; the change still applies for this session. */
  error = $state("");
  /** The file's text as last read or written, for the JSON view in Settings. */
  content = $state("");

  private ids = () => [LEADER_ID, ...keys.actions.map((a) => a.id)];

  async init(): Promise<void> {
    settings.onShortcuts = (s) => void this.write(s);
    onKeybindings((f) => this.apply(f));
    try {
      const f = await KeybindingsService.Read();
      this.path = f.path;
      if (f.exists) {
        this.apply(f);
        clearLegacyShortcuts();
        return;
      }
      // First start with the file: carry over what an older hui kept in localStorage.
      const legacy = legacyShortcuts();
      if (Object.keys(legacy).length) {
        settings.shortcuts = legacy;
        await this.write(legacy);
      }
      clearLegacyShortcuts();
    } catch (e) {
      this.error = `Could not read keybindings.json: ${e}`;
    }
  }

  /** Takes a file's content as the bindings, unless it cannot be read at all. */
  apply(f: KeybindingsFile): void {
    this.path = f.path || this.path;
    this.content = f.exists ? f.content : "";
    const parsed = parseKeybindings(f.exists ? f.content : "", this.ids());
    this.problems = parsed.problems;
    if (parsed.overrides) settings.shortcuts = parsed.overrides;
  }

  async write(s: ShortcutOverrides): Promise<void> {
    try {
      const text = serializeKeybindings(s, this.ids());
      await KeybindingsService.Write(text);
      this.content = text;
      this.error = "";
      // What Settings writes is valid by construction; old complaints about the file are moot.
      this.problems = [];
    } catch (e) {
      this.error = `Could not save keybindings.json: ${e}`;
    }
  }

  /** The text for the JSON view: the file, or the current bindings when there is no file yet. */
  get text(): string {
    const blank = !this.content.trim() || this.content.trim() === "{}";
    return !blank ? this.content : serializeKeybindings($state.snapshot(settings.shortcuts), this.ids());
  }

  /**
   * Saves text typed in the JSON view, as is, even when it does not parse: like any editor, the
   * file holds what was typed, and the problems list says what does not apply yet.
   */
  async saveText(text: string): Promise<void> {
    try {
      await KeybindingsService.Write(text);
      this.error = "";
    } catch (e) {
      this.error = `Could not save keybindings.json: ${e}`;
      throw e;
    }
    this.apply({ path: this.path, exists: true, content: text });
  }

  /** Opens the file in the system's editor, writing the current bindings first if it is new. */
  async open(): Promise<void> {
    try {
      await KeybindingsService.Open(serializeKeybindings($state.snapshot(settings.shortcuts), this.ids()));
    } catch (e) {
      this.error = `Could not open keybindings.json: ${e}`;
    }
  }
}

export const keybindings = new KeybindingsState();
