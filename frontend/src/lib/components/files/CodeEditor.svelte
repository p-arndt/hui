<script lang="ts" module>
  import { Vim } from "@replit/codemirror-vim";
  import type { EditorView as View } from "@codemirror/view";

  // :w saves the editor it was typed in. Vim's ex commands are global, so every mounted editor
  // registers its save here and one command looks it up.
  const savers = new Map<View, () => void>();
  Vim.defineEx("write", "w", (cm: { cm6: View }) => savers.get(cm.cm6)?.());
</script>

<script lang="ts">
  // The built-in editor for remote files: CodeMirror 6 (as in guckpg), language picked from the
  // file name, the Console syntax colours, optional vim mode (:w saves), Ctrl+S saves.
  import { onMount, untrack } from "svelte";
  import { basicSetup } from "codemirror";
  import { EditorView, keymap } from "@codemirror/view";
  import { Annotation, Compartment, EditorState, Prec, type Extension } from "@codemirror/state";
  import { indentWithTab } from "@codemirror/commands";
  import { HighlightStyle, LanguageDescription, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
  import { languages } from "@codemirror/language-data";
  import { properties } from "@codemirror/legacy-modes/mode/properties";
  import { tags } from "@lezer/highlight";
  import { vim } from "@replit/codemirror-vim";

  let {
    value,
    filename,
    vimMode = false,
    autoSave = false,
    fontSize = 13,
    lineWrap = false,
    readOnly = false,
    extensions = [],
    ondirty,
    onsave,
  }: {
    /** The saved content; changing it (another file, or after a save) resets the editor. */
    value: string;
    filename: string;
    vimMode?: boolean;
    /** Save on its own AUTO_SAVE_MS after the last edit. */
    autoSave?: boolean;
    fontSize?: number;
    /** Wrap long lines instead of scrolling sideways; for short config files shown in a panel. */
    lineWrap?: boolean;
    /** No edits, opened at the end of the text; for the tail of a file too large to show whole. */
    readOnly?: boolean;
    /** Extra CodeMirror extensions, e.g. completion and lint for a file the app knows the shape of. */
    extensions?: Extension[];
    ondirty?: (dirty: boolean) => void;
    /** Called with the current text; resolve when it is on the server. quiet: an auto save. */
    onsave: (text: string, quiet?: boolean) => Promise<void>;
  } = $props();

  let host: HTMLDivElement;
  let view: EditorView | undefined;
  let saved = untrack(() => value);
  let langFor = untrack(() => filename);
  const lang = new Compartment();
  const vimC = new Compartment();
  const sizeC = new Compartment();
  const roC = new Compartment();
  /** Marks the editor's own document replacement (a new value), which read-only lets through. */
  const reset = Annotation.define<boolean>();
  /** readOnly alone only stops well-behaved commands; the filter also stops vim's x, dd and i. */
  const roExt = (on: boolean): Extension =>
    on ? [EditorState.readOnly.of(true), EditorState.changeFilter.of((tr) => tr.annotation(reset) === true)] : [];

  /** A read-only view shows the tail of a file: put the cursor on its last line. */
  function revealEnd(v: EditorView): void {
    const end = v.state.doc.length;
    v.dispatch({ selection: { anchor: end }, effects: EditorView.scrollIntoView(end, { y: "end" }) });
  }

  // Colours from the Console tokens, so light and dark both work and match guckpg.
  const highlight = HighlightStyle.define([
    { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], color: "var(--syntax-keyword)", fontWeight: "500" },
    { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.character], color: "var(--syntax-string)" },
    { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.literal], color: "var(--syntax-number)" },
    { tag: [tags.lineComment, tags.blockComment, tags.comment], color: "var(--color-muted)", fontStyle: "italic" },
    { tag: [tags.typeName, tags.className, tags.standard(tags.name), tags.namespace], color: "var(--syntax-type)" },
    { tag: [tags.propertyName, tags.attributeName, tags.definition(tags.propertyName), tags.labelName], color: "var(--syntax-property)" },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "var(--syntax-keyword)" },
    { tag: [tags.heading, tags.strong], fontWeight: "600", color: "var(--color-ink)" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: [tags.link, tags.url], color: "var(--color-accent-text)", textDecoration: "underline" },
    { tag: [tags.meta, tags.processingInstruction, tags.annotation], color: "var(--color-cool)" },
    { tag: [tags.operator, tags.punctuation, tags.separator, tags.bracket], color: "var(--muted-foreground)" },
    { tag: tags.invalid, color: "var(--color-bad)" },
  ]);

  const theme = EditorView.theme({
    "&": { height: "100%", backgroundColor: "transparent", color: "var(--color-ink)" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { fontFamily: "var(--font-outlier)", lineHeight: "1.6" },
    ".cm-content": { caretColor: "var(--color-accent-text)", padding: "8px 0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--color-accent-text)", borderLeftWidth: "2px" },
    ".cm-fat-cursor": { background: "var(--color-accent) !important", color: "var(--color-accent-ink) !important" },
    "&:not(.cm-focused) .cm-fat-cursor": { background: "none !important", outline: "1px solid var(--color-accent)" },
    ".cm-gutters": { backgroundColor: "transparent", color: "var(--muted-foreground)", border: "none", paddingLeft: "6px" },
    ".cm-lineNumbers .cm-gutterElement": { opacity: "0.6", padding: "0 12px 0 8px" },
    ".cm-activeLineGutter .cm-gutterElement, .cm-activeLineGutter": { opacity: "1", color: "var(--color-ink-2)" },
    ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--syntax-active-line)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "var(--syntax-selection) !important",
    },
    ".cm-matchingBracket": { backgroundColor: "var(--color-accent-soft)", outline: "none" },
    ".cm-searchMatch": { backgroundColor: "color-mix(in oklab, var(--syntax-number) 25%, transparent)" },
    ".cm-searchMatch-selected": { backgroundColor: "color-mix(in oklab, var(--syntax-number) 45%, transparent)" },
    ".cm-foldPlaceholder": { backgroundColor: "var(--color-hover)", border: "none", color: "var(--muted-foreground)" },
    ".cm-tooltip, .cm-panels": {
      backgroundColor: "var(--popover)",
      color: "var(--popover-foreground)",
      border: "1px solid var(--color-rule-2)",
      borderRadius: "6px",
    },
    ".cm-panels-bottom": { borderTop: "1px solid var(--color-rule)", borderRadius: "0" },
    ".cm-panel input, .cm-panel button": { fontFamily: "var(--font-body)", fontSize: "12px" },
    ".cm-vim-panel": { fontFamily: "var(--font-outlier)", padding: "2px 8px" },
    ".cm-vim-panel input": { fontFamily: "var(--font-outlier)", color: "var(--color-ink)" },
  });

  const sizeExt = (px: number) => EditorView.theme({ "&": { fontSize: `${px}px` } });

  /** The gutter stays put while the text scrolls sideways under it, so it needs a solid fill.
   *  bg-work is the file preview's surface; wrapped editors never scroll sideways and stay clear. */
  const solidGutter = Prec.high(EditorView.theme({ ".cm-gutters": { backgroundColor: "var(--color-work)" } }));

  /** Finds the language for a file name; .env and friends fall back to key=value. */
  async function languageFor(name: string) {
    const lower = name.toLowerCase();
    if (lower === ".env" || lower.startsWith(".env.") || lower.endsWith(".env") || lower.endsWith(".properties")) {
      return StreamLanguage.define(properties);
    }
    // JSON with comments (tsconfig, VS Code's settings, hui's keybindings): JavaScript colours them right.
    if (/\.(jsonc|json5)$/.test(lower)) return (await LanguageDescription.matchLanguageName(languages, "javascript")?.load()) ?? [];
    const desc =
      LanguageDescription.matchFilename(languages, name) ??
      (lower.startsWith("dockerfile") || lower.endsWith(".dockerfile") ? LanguageDescription.matchLanguageName(languages, "dockerfile") : null) ??
      (lower.endsWith(".conf") && lower.includes("nginx") ? LanguageDescription.matchLanguageName(languages, "nginx") : null) ??
      (/\.(sh|bash|zsh)$|^\.(bashrc|zshrc|profile|bash_profile)$/.test(lower) ? LanguageDescription.matchLanguageName(languages, "shell") : null);
    return desc ? await desc.load() : [];
  }

  /** Saves the current text (also bound to Ctrl+S and :w). Rejects if the save failed. */
  export async function save(): Promise<void> {
    await write(false);
    autoFailed = false;
  }

  let writing = false;
  async function write(quiet: boolean): Promise<void> {
    // Read-only text is only part of the file: writing it back would cut the file down.
    if (!view || readOnly) return;
    const text = view.state.doc.toString();
    writing = true;
    try {
      await onsave(text, quiet);
    } finally {
      writing = false;
    }
    saved = text;
    // Typing may have gone on while the write was in flight.
    ondirty?.(view ? view.state.doc.toString() !== saved : false);
  }

  const AUTO_SAVE_MS = 1000;
  let autoTimer: ReturnType<typeof setTimeout> | undefined;
  /** After a failed auto save, wait for a manual one instead of failing on every pause. */
  let autoFailed = false;

  function scheduleAutoSave(): void {
    clearTimeout(autoTimer);
    if (!autoSave || autoFailed) return;
    autoTimer = setTimeout(() => {
      if (!view || view.state.doc.toString() === saved) return;
      if (writing) return scheduleAutoSave();
      void write(true).catch(() => (autoFailed = true));
    }, AUTO_SAVE_MS);
  }


  onMount(() => {
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          vimC.of(vimMode ? vim({ status: true }) : []),
          basicSetup,
          keymap.of([indentWithTab]),
          Prec.highest(
            keymap.of([
              {
                key: "Mod-s",
                preventDefault: true,
                run: () => {
                  void save();
                  return true;
                },
              },
            ]),
          ),
          lang.of([]),
          roC.of(roExt(untrack(() => readOnly))),
          ...(untrack(() => lineWrap) ? [EditorView.lineWrapping] : [solidGutter]),
          ...untrack(() => extensions),
          sizeC.of(sizeExt(fontSize)),
          syntaxHighlighting(highlight),
          theme,
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return;
            const dirty = u.state.doc.toString() !== saved;
            ondirty?.(dirty);
            if (dirty) scheduleAutoSave();
          }),
        ],
      }),
    });
    void languageFor(filename).then((l) => view?.dispatch({ effects: lang.reconfigure(l) }));
    const v = view;
    if (untrack(() => readOnly)) revealEnd(v);
    savers.set(v, () => void save().catch(() => {}));
    return () => {
      clearTimeout(autoTimer);
      savers.delete(v);
      v.destroy();
    };
  });

  // A new file (or a reload after save elsewhere) replaces the document.
  $effect(() => {
    const v = value;
    const f = filename;
    untrack(() => {
      if (view && f !== langFor) {
        langFor = f;
        void languageFor(f).then((l) => view?.dispatch({ effects: lang.reconfigure(l) }));
      }
      if (!view || view.state.doc.toString() === v) {
        saved = v;
        return;
      }
      saved = v;
      clearTimeout(autoTimer);
      autoFailed = false;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: v },
        selection: { anchor: 0 },
        annotations: reset.of(true),
      });
      view.scrollDOM.scrollTop = 0;
      if (readOnly) revealEnd(view);
      ondirty?.(false);
    });
  });

  $effect(() => {
    const on = vimMode;
    untrack(() => view?.dispatch({ effects: vimC.reconfigure(on ? vim({ status: true }) : []) }));
  });
  $effect(() => {
    const ro = readOnly;
    untrack(() => view?.dispatch({ effects: roC.reconfigure(roExt(ro)) }));
  });
  $effect(() => {
    const px = fontSize;
    untrack(() => view?.dispatch({ effects: sizeC.reconfigure(sizeExt(px)) }));
  });

  export function focus(): void {
    view?.focus();
  }
</script>

<div bind:this={host} class="h-full min-h-0 w-full"></div>
