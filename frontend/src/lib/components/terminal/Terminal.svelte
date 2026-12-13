<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Terminal } from "@xterm/xterm";
  import { FitAddon } from "@xterm/addon-fit";
  import { WebLinksAddon } from "@xterm/addon-web-links";
  import "@xterm/xterm/css/xterm.css";
  import { Browser, Clipboard } from "@wailsio/runtime";
  import { SessionService } from "$bindings/hui/services";
  import { b64ToBytes, onShellData, onShellExit } from "$lib/events";
  import { ws, hasControlChars, type Tab } from "$lib/state/workspace.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import { appearance } from "$lib/state/appearance.svelte";
  import { Button } from "$lib/components/ui/button";
  import { terminalTheme, terminalThemeFor } from "./theme";

  let { tab, active, onready }: { tab: Tab; active: boolean; onready?: () => void } = $props();

  const FONT = '"Atkinson Hyperlegible Mono", "Cascadia Code", Consolas, ui-monospace, monospace';

  let container: HTMLDivElement | undefined = $state();
  // dark keeps the graphite frame in both app themes; match takes the surface; glass shows the backdrop.
  const wrapperBg = $derived(
    settings.terminalStyle === "dark" ? "bg-[#111418]" : settings.terminalStyle === "glass" ? "bg-transparent" : "bg-work",
  );
  let term = $state.raw<Terminal | undefined>();
  // Plain (non-reactive) helpers, set once the terminal exists.
  let refit: (() => void) | undefined;
  let lastCols = 0;
  let lastRows = 0;

  onMount(() => {
    if (!container) return;
    const t = new Terminal({
      fontFamily: FONT,
      fontSize: settings.fontSize,
      cursorStyle: settings.cursorStyle,
      cursorBlink: settings.cursorBlink,
      scrollback: settings.scrollback,
      allowProposedApi: true,
      allowTransparency: true,
      theme: terminalTheme,
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.loadAddon(new WebLinksAddon((_e, uri) => Browser.OpenURL(uri)));
    t.open(container);
    term = t;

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
      ws.markExited(tab.id);
    });

    const dataSub = t.onData((d) => SessionService.Write(tab.id, d).catch(() => {}));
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
        if (text) t.paste(text);
      } catch {
        /* empty or non-text clipboard */
      }
    }
    // Right-click: copy the selection, or paste when there is none (Windows Terminal).
    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      if (t.hasSelection()) copySelection();
      else void pasteClipboard();
    };
    const host = container!;
    host.addEventListener("contextmenu", onContext);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(doFit, 50);
    });
    ro.observe(container);
    doFit();

    return () => {
      clearTimeout(timer);
      host.removeEventListener("contextmenu", onContext);
      ro.disconnect();
      offData();
      offExit();
      dataSub.dispose();
      binarySub.dispose();
      oscSub.dispose();
      t.dispose();
      refit = undefined;
      term = undefined;
    };
  });

  // Preferences: push into the live terminal, then refit (cell size changes with font size).
  $effect(() => {
    const t = term;
    if (!t) return;
    t.options.fontSize = settings.fontSize;
    t.options.cursorStyle = settings.cursorStyle;
    t.options.cursorBlink = settings.cursorBlink;
    t.options.scrollback = settings.scrollback;
    refit?.();
  });

  // Colors follow the terminal style and the app theme/backdrop. Resolved in a frame, because the
  // <html> classes and CSS variables are updated by another effect in the same tick.
  $effect(() => {
    const t = term;
    const host = container;
    const style = settings.terminalStyle;
    const appTheme = settings.theme;
    void appearance.background;
    if (!t || !host) return;
    const frame = requestAnimationFrame(() => {
      t.options.theme = terminalThemeFor(style, appTheme, host);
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
        t.focus();
      });
    }
  });
</script>

<div
  class="relative h-full w-full pl-3 pt-2 {wrapperBg}"
  data-terminal-glass={settings.terminalStyle === "glass" ? "" : undefined}
>
  <div bind:this={container} class="h-full w-full"></div>

  {#if tab.exited}
    <div
      class="absolute right-3 bottom-3 z-10 flex items-center gap-2 rounded-lg bg-[var(--solid-paper-2)] py-1 pr-1 pl-2.5 shadow-(--shadow-float)"
      role="status"
    >
      <span class="text-xs text-muted-foreground">Session ended</span>
      <Button variant="outline" size="xs" onclick={() => void ws.reconnect(tab.alias)}>Reconnect</Button>
    </div>
  {/if}
</div>
