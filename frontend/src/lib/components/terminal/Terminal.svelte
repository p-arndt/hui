<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Terminal } from "@xterm/xterm";
  import { FitAddon } from "@xterm/addon-fit";
  import { WebLinksAddon } from "@xterm/addon-web-links";
  import "@xterm/xterm/css/xterm.css";
  import { Browser, Clipboard } from "@wailsio/runtime";
  import { SessionService } from "$bindings/hui/services";
  import { b64ToBytes, onShellData, onShellExit } from "$lib/events";
  import { ws, type Tab } from "$lib/state/workspace.svelte";
  import { hasControlChars } from "$lib/remote";
  import { settings } from "$lib/state/settings.svelte";
  import { appearance } from "$lib/state/appearance.svelte";
  import { terminalImage } from "$lib/state/terminal-image.svelte";
  import { Button } from "$lib/components/ui/button";
  import ConfirmDialog from "$lib/components/common/ConfirmDialog.svelte";
  import { inactiveCursor, terminalTheme, terminalFrame, terminalThemeFor } from "./theme";
  import { offerSearch } from "$lib/state/terminal-search.svelte";
  import { openTerminal } from "./open-terminal";
  import { PaneSearch } from "./pane-search.svelte";
  import { searchColors } from "./search";
  import TerminalSearch from "./TerminalSearch.svelte";

  let {
    tab,
    active,
    onready,
    onexit,
    onrestart,
  }: {
    tab: Tab;
    active: boolean;
    onready?: () => void;
    /** Set when the terminal is not a workspace tab (e.g. embedded in the file preview). */
    onexit?: () => void;
    /** Offered instead of Reconnect once the session has ended, with onexit. */
    onrestart?: () => void;
  } = $props();

  const FONT = '"Atkinson Hyperlegible Mono", "Cascadia Code", Consolas, ui-monospace, monospace';
  /** The chosen font first, the bundled one as the fallback for anything it lacks. */
  const fontStack = (name: string) => (name ? `"${name}", ${FONT}` : FONT);

  let container: HTMLDivElement | undefined = $state();
  let bar: HTMLElement | undefined = $state();
  // The wrapper paints the terminal's background (--term-bg), so padding, an image and the
  // see-through window all sit on one surface. dark keeps graphite in both app themes; match
  // takes the surface; glass shows the backdrop. Set properly by the colour effect below.
  let termBg = $state(terminalFrame(settings.terminalStyle, settings.colorScheme));
  /** xterm draws no background of its own: an image or the desktop shows behind the text. */
  const clear = $derived(!!terminalImage.image || appearance.seeThrough);
  /** The pointer is hidden while typing, until the mouse moves. */
  let mouseHidden = $state(false);
  /** Several lines waiting for a yes before they go to a shell that would run each one. */
  let pendingPaste = $state<string | null>(null);
  /** Lines in the waiting paste, any line ending counted; a trailing newline adds none. */
  const pasteLines = $derived(pendingPaste?.split(/\r\n|\r|\n/).filter(Boolean).length ?? 0);
  const reconnecting = $derived(ws.returning(tab));
  const imageSize = $derived(
    { cover: "cover", contain: "contain", stretch: "100% 100%", tile: "auto" }[settings.imageFit],
  );
  let term = $state.raw<Terminal | undefined>();
  let search = $state.raw<PaneSearch | undefined>();
  // Plain (non-reactive) helpers, set once the terminal exists.
  let refit: (() => void) | undefined;
  let lastCols = 0;
  let lastRows = 0;

  onMount(() => {
    if (!container) return;
    const t = new Terminal({
      fontFamily: fontStack(settings.fontFamily),
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      letterSpacing: settings.letterSpacing,
      scrollSensitivity: settings.scrollSpeed,
      cursorStyle: settings.cursorStyle,
      cursorInactiveStyle: inactiveCursor(settings.cursorStyle),
      cursorBlink: settings.cursorBlink,
      scrollback: settings.scrollback,
      allowProposedApi: true,
      allowTransparency: true,
      theme: terminalTheme,
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.loadAddon(new WebLinksAddon((_e, uri) => Browser.OpenURL(uri)));
    openTerminal(t, container);
    term = t;
    const finder = new PaneSearch(t);
    search = finder;
    const offOffer = offerSearch(container, () => finder.show());
    container.addEventListener("pointerdown", finder.release);

    // Fit only when the container has a size (hidden tabs are display:none) and tell the
    // backend only when the grid actually changed. tab.id is read at call time: a reconnect
    // swaps the id of the same tab.
    const doFit = () => {
      if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
      f.fit();
      if (t.cols !== lastCols || t.rows !== lastRows) {
        lastCols = t.cols;
        lastRows = t.rows;
        SessionService.Resize(tab.id, t.cols, t.rows).catch(() => {});
      }
    };
    refit = doFit;

    // The first output (the prompt) is the moment the shell is worth looking at.
    let ready = false;
    const offData = onShellData((e) => {
      if (e.id !== tab.id) return;
      t.write(b64ToBytes(e.data), () => {
        if (ready) return;
        ready = true;
        onready?.();
      });
    });
    const offExit = onShellExit((e) => {
      if (e.id !== tab.id) return;
      t.write(`\r\n\x1b[2m[session closed${e.error ? ": " + e.error : ""}]\x1b[0m\r\n`);
      if (onexit) onexit();
      else ws.markExited(tab.id);
    });

    const dataSub = t.onData((d) => SessionService.Write(tab.id, d).catch(() => {}));
    // Keys only: onData also carries mouse reports (htop, vim), and a click is not typing.
    const keySub = t.onKey(() => {
      if (settings.hideMouseWhileTyping) mouseHidden = true;
    });
    // Copy on select: once the selection settles, so a drag does not copy every step of it.
    let selTimer: ReturnType<typeof setTimeout> | undefined;
    const selSub = t.onSelectionChange(() => {
      if (!settings.copyOnSelect || finder.selecting) return;
      clearTimeout(selTimer);
      selTimer = setTimeout(() => {
        const text = t.getSelection();
        if (text) void Clipboard.SetText(text);
      }, 150);
    });
    const binarySub = t.onBinary((b) => SessionService.Write(tab.id, b).catch(() => {}));

    // The remote shell reports its cwd via OSC 7 (file://host/path).
    const oscSub = t.parser.registerOscHandler(7, (data) => {
      try {
        const u = new URL(data);
        if (u.protocol === "file:") {
          const path = decodeURIComponent(u.pathname);
          if (!hasControlChars(path)) ws.setCwd(tab.id, path);
        }
      } catch {
        /* malformed report: ignore */
      }
      return true;
    });

    t.attachCustomKeyEventHandler((ev) => {
      // AltGr arrives as Ctrl+Alt on many layouts; it types characters, so the shell keeps it.
      if (ev.ctrlKey && ev.altKey) return true;
      // Ctrl+Tab is the app's tab switcher.
      if (ev.key === "Tab" && ev.ctrlKey) return false;
      // Shift+Insert pastes too, through the same check as Ctrl+V.
      if (ev.shiftKey && !ev.ctrlKey && !ev.altKey && ev.key === "Insert") {
        if (ev.type === "keydown") {
          ev.preventDefault();
          void pasteClipboard();
        }
        return false;
      }
      // Alt+digit is the app's tab jump.
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && /^[0-9]$/.test(ev.key)) return false;
      // Copy and paste like Windows Terminal: Ctrl+C copies when there is a selection (and is
      // ^C otherwise), Ctrl+V pastes; the Ctrl+Shift forms always do. The system clipboard goes
      // through Wails, since navigator.clipboard is not reliably allowed in the webview.
      if (ev.ctrlKey && !ev.altKey && !ev.metaKey) {
        const key = ev.key.toLowerCase();
        if (key === "c" && (ev.shiftKey || t.hasSelection())) {
          if (ev.type === "keydown") copySelection();
          return false;
        }
        if (key === "v") {
          if (ev.type === "keydown") {
            ev.preventDefault();
            void pasteClipboard();
          }
          return false;
        }
        // Every other Ctrl+Shift+letter belongs to the app's window shortcuts (T, W, K, ...).
        if (ev.shiftKey && /^[a-z]$/.test(key)) return false;
      }
      return true;
    });

    function copySelection(): void {
      const text = t.getSelection();
      if (!text) return;
      void Clipboard.SetText(text);
      t.clearSelection();
    }
    async function pasteClipboard(): Promise<void> {
      try {
        const text = await Clipboard.Text();
        if (text) guardedPaste(text);
      } catch {
        /* empty or non-text clipboard */
      }
    }
    // A shell without bracketed paste runs every line as it arrives, a trailing newline
    // included (Ghostty's paste protection): ask first.
    function guardedPaste(text: string): void {
      if (settings.pasteProtection && /[\r\n]/.test(text) && !t.modes.bracketedPasteMode) {
        pendingPaste = text;
        return;
      }
      t.paste(text);
    }
    // Any other paste (the webview's own, e.g. from an IME or a menu) goes through the same check:
    // caught on the way down, before xterm's textarea sees it.
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text/plain");
      e.preventDefault();
      e.stopPropagation();
      if (text) guardedPaste(text);
    };
    // Right-click: copy the selection, or paste when there is none (Windows Terminal).
    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      if (t.hasSelection()) copySelection();
      else void pasteClipboard();
    };
    const host = container!;
    host.addEventListener("contextmenu", onContext);
    host.addEventListener("paste", onPaste, true);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(doFit, 50);
    });
    ro.observe(container);
    doFit();

    return () => {
      clearTimeout(timer);
      clearTimeout(selTimer);
      selSub.dispose();
      keySub.dispose();
      offOffer();
      host.removeEventListener("pointerdown", finder.release);
      host.removeEventListener("contextmenu", onContext);
      host.removeEventListener("paste", onPaste, true);
      ro.disconnect();
      offData();
      offExit();
      dataSub.dispose();
      binarySub.dispose();
      oscSub.dispose();
      t.dispose();
      refit = undefined;
      term = undefined;
      search = undefined;
    };
  });

  // Preferences: push into the live terminal, then refit (cell size changes with font size).
  $effect(() => {
    const t = term;
    if (!t) return;
    t.options.fontSize = settings.fontSize;
    t.options.fontFamily = fontStack(settings.fontFamily);
    t.options.lineHeight = settings.lineHeight;
    t.options.letterSpacing = settings.letterSpacing;
    t.options.cursorStyle = settings.cursorStyle;
    t.options.cursorInactiveStyle = inactiveCursor(settings.cursorStyle);
    t.options.cursorBlink = settings.cursorBlink;
    t.options.scrollback = settings.scrollback;
    t.options.scrollSensitivity = settings.scrollSpeed;
    void settings.paddingX;
    void settings.paddingY;
    refit?.();
    // A web font may still be loading; its metrics differ from the fallback's.
    let live = true;
    void document.fonts.ready.then(() => live && refit?.());
    return () => {
      live = false;
    };
  });

  // Colors follow the terminal style and the app theme/backdrop. Resolved in a frame, because the
  // <html> classes and CSS variables are updated by another effect in the same tick.
  $effect(() => {
    const t = term;
    const host = container;
    const style = settings.terminalStyle;
    const appTheme = settings.theme;
    const scheme = settings.colorScheme;
    const isClear = clear;
    const finder = search;
    // The current match is the terminal's selection, and xterm paints that over any highlight.
    const onMatch = !!finder?.open && finder.holding;
    void appearance.background;
    if (!t || !host) return;
    const frame = requestAnimationFrame(() => {
      const { theme, background } = terminalThemeFor(style, appTheme, host, scheme, isClear);
      const colors = searchColors(theme);
      finder?.setColors(colors);
      if (onMatch) {
        theme.selectionBackground = theme.selectionInactiveBackground = colors.current;
        theme.selectionForeground = colors.currentText;
      }
      t.options.theme = theme;
      termBg = background;
    });
    return () => cancelAnimationFrame(frame);
  });

  // A reconnect swaps the shell id; the new shell opens at 120x32, so resend our size.
  $effect(() => {
    void tab.id;
    untrack(() => {
      lastCols = 0;
      lastRows = 0;
      refit?.();
    });
  });

  $effect(() => {
    if (active && term) {
      const t = term;
      refit?.();
      // In a split the body can still be hidden in this flush (its group not measured yet),
      // and focusing a hidden textarea does nothing.
      requestAnimationFrame(() => {
        refit?.();
        // A reconnect runs this too, and must not pull what is being typed in the bar into the shell.
        if (!bar?.contains(document.activeElement)) t.focus();
      });
    }
  });
</script>

<!-- The mousemove only brings the hidden pointer back; it is not an interaction. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="relative h-full w-full bg-(--term-bg)"
  style:--term-bg={termBg}
  style:padding="{settings.paddingY}px {settings.paddingX}px"
  data-terminal=""
  data-terminal-glass={settings.terminalStyle === "glass" ? "" : undefined}
  data-terminal-clear={clear ? "" : undefined}
  data-mouse-hidden={settings.hideMouseWhileTyping && mouseHidden ? "" : undefined}
  onmousemove={() => (mouseHidden = false)}
>
  {#if terminalImage.image}
    <div
      class="pointer-events-none absolute inset-0"
      aria-hidden="true"
      style:background-image='url("{terminalImage.image}")'
      style:background-size={imageSize}
      style:background-repeat={settings.imageFit === "tile" ? "repeat" : "no-repeat"}
      style:background-position={settings.imagePosition}
      style:opacity={settings.imageOpacity / 100}
    ></div>
  {/if}
  <div bind:this={container} class="relative h-full w-full"></div>

  {#if search?.open}<TerminalSearch {search} bind:ref={bar} />{/if}

  {#if tab.exited}
    <div
      class="absolute right-3 bottom-3 z-10 flex items-center gap-2 rounded-lg bg-(--solid-paper-2) py-1 pr-1 pl-2.5 shadow-(--shadow-float)"
      role="status"
    >
      <span class="text-xs text-muted-foreground">
        {tab.once ? (tab.lost ? "Interrupted, it may not have finished" : "Finished") : reconnecting ? "Reconnecting…" : tab.lost ? "Connection lost" : "Session ended"}
      </span>
      {#if reconnecting}
        <Button variant="ghost" size="xs" onclick={() => ws.stopReconnecting(tab.alias)}>Cancel</Button>
        <Button variant="outline" size="xs" onclick={() => void ws.reconnect(tab.alias)}>Reconnect now</Button>
      {:else if onrestart}
        <Button variant="outline" size="xs" onclick={onrestart}>Restart</Button>
      {:else if tab.once}
        <Button variant="outline" size="xs" onclick={() => ws.closeTab(tab.id)}>Close</Button>
      {:else}
        <Button variant="outline" size="xs" onclick={() => void ws.reconnect(tab.alias)}>Reconnect</Button>
      {/if}
    </div>
  {/if}
</div>

<ConfirmDialog
  open={pendingPaste !== null}
  title="Paste several lines?"
  confirmLabel="Paste"
  onconfirm={() => {
    if (pendingPaste !== null) term?.paste(pendingPaste);
    pendingPaste = null;
    term?.focus();
  }}
  oncancel={() => {
    pendingPaste = null;
    term?.focus();
  }}
>
  This shell runs each line as soon as it arrives: {pasteLines === 1 ? "the line runs" : `all ${pasteLines} lines run`} right away.
</ConfirmDialog>

<style>
  /* Nothing behind the cells when an image or the desktop should show. */
  [data-terminal-clear] :global(.xterm .xterm-viewport) {
    background-color: transparent;
  }
  [data-mouse-hidden] :global(.xterm),
  [data-mouse-hidden] :global(.xterm *) {
    cursor: none !important;
  }
</style>
