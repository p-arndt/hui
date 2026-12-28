<script lang="ts">
  // A small, read-only terminal with fixed sample output: it shows the Terminal page's settings as
  // they are set, with no connection behind it. It takes no input and is kept out of the tab order.
  import { onMount } from "svelte";
  import { Terminal } from "@xterm/xterm";
  import { FitAddon } from "@xterm/addon-fit";
  import "@xterm/xterm/css/xterm.css";
  import { settings } from "$lib/state/settings.svelte";
  import { appearance } from "$lib/state/appearance.svelte";
  import { terminalImage } from "$lib/state/terminal-image.svelte";
  import { openTerminal } from "$lib/components/terminal/open-terminal";
  import { terminalThemeFor } from "$lib/components/terminal/theme";

  // Same stack and image sizing as Terminal.svelte (not exported there): keep the two in step.
  const FONT = '"Atkinson Hyperlegible Mono", "Cascadia Code", Consolas, ui-monospace, monospace';
  const fontStack = (name: string) => (name ? `"${name}", ${FONT}` : FONT);
  const imageSize = $derived(
    ({ cover: "cover", contain: "contain", stretch: "100% 100%", tile: "auto" } as const)[settings.imageFit],
  );
  /**
   * Plain output: a short listing with colour, and a second prompt with the cursor. xterm draws
   * none before the first focus, which never comes here, unless the output switches screens: ?47l
   * goes to the normal one, where it already is.
   */
  const SAMPLE = [
    "\x1b[1;32myou@server\x1b[0m:\x1b[1;34m~\x1b[0m$ ls",
    "\x1b[1;34msrc\x1b[0m  \x1b[1;32mdeploy.sh\x1b[0m  \x1b[33mnotes.md\x1b[0m  \x1b[31merror.log\x1b[0m  \x1b[36mlink\x1b[0m",
    "\x1b[1;32myou@server\x1b[0m:\x1b[1;34m~\x1b[0m$ \x1b[?47l",
  ].join("\r\n");

  let container: HTMLDivElement | undefined = $state();
  let term = $state.raw<Terminal | undefined>();
  let termBg = $state("#111418");
  /** Set once the terminal exists, so the effects can refit it. */
  let refit: (() => void) | undefined;
  const clear = $derived(!!terminalImage.image || appearance.seeThrough);

  onMount(() => {
    if (!container) return;
    const t = new Terminal({
      disableStdin: true,
      fontFamily: fontStack(settings.fontFamily),
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      letterSpacing: settings.letterSpacing,
      cursorStyle: settings.cursorStyle,
      cursorBlink: settings.cursorBlink,
      // Unfocused, xterm draws an outline cursor; the preview is never focused, so show the chosen style.
      cursorInactiveStyle: settings.cursorStyle,
      scrollback: 200,
      allowTransparency: true,
      theme: {},
    });
    const fit = new FitAddon();
    t.loadAddon(fit);
    openTerminal(t, container);
    // Keep it out of the tab order: nothing here should take the keyboard.
    t.textarea?.setAttribute("tabindex", "-1");
    term = t;

    const write = () => {
      t.reset();
      t.write(SAMPLE);
    };
    const doFit = () => {
      if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
      fit.fit();
    };
    refit = doFit;
    write();
    doFit();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(doFit, 50);
    });
    ro.observe(container);

    return () => {
      clearTimeout(timer);
      ro.disconnect();
      refit = undefined;
      term = undefined;
      t.dispose();
    };
  });

  // Font and cursor: pushed into the live preview, then refit (the cell size changes with them).
  $effect(() => {
    const t = term;
    if (!t) return;
    t.options.fontSize = settings.fontSize;
    t.options.fontFamily = fontStack(settings.fontFamily);
    t.options.lineHeight = settings.lineHeight;
    t.options.letterSpacing = settings.letterSpacing;
    t.options.cursorStyle = settings.cursorStyle;
    t.options.cursorInactiveStyle = settings.cursorStyle;
    t.options.cursorBlink = settings.cursorBlink;
    refit?.();
    // A web font may still be loading; its metrics differ from the fallback's.
    let live = true;
    void document.fonts.ready.then(() => live && refit?.());
    return () => {
      live = false;
    };
  });

  // Colours follow the terminal style, scheme, app theme and backdrop, as in Terminal.svelte. Read
  // a frame later: the <html> classes and CSS variables are set by another effect in the same tick.
  $effect(() => {
    const t = term;
    const host = container;
    const style = settings.terminalStyle;
    const appTheme = settings.theme;
    const scheme = settings.colorScheme;
    const isClear = clear;
    void appearance.background;
    if (!t || !host) return;
    const frame = requestAnimationFrame(() => {
      const { theme, background } = terminalThemeFor(style, appTheme, host, scheme, isClear);
      t.options.theme = theme;
      termBg = background;
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<!-- The wrapper carries the same data attributes as Terminal.svelte, so app.css styles it alike. -->
<div
  class="relative h-full w-full overflow-hidden rounded-xl bg-(--term-bg) ring-1 ring-foreground/6"
  style:--term-bg={termBg}
  style:padding="{settings.paddingY}px {settings.paddingX}px"
  data-terminal=""
  data-terminal-glass={settings.terminalStyle === "glass" ? "" : undefined}
  data-terminal-clear={clear ? "" : undefined}
  aria-hidden="true"
  inert
>
  {#if terminalImage.image}
    <div
      class="pointer-events-none absolute inset-0"
      style:background-image='url("{terminalImage.image}")'
      style:background-size={imageSize}
      style:background-repeat={settings.imageFit === "tile" ? "repeat" : "no-repeat"}
      style:background-position={settings.imagePosition}
      style:opacity={settings.imageOpacity / 100}
    ></div>
  {/if}
  <div bind:this={container} class="relative h-full w-full"></div>
</div>

<style>
  /* xterm's black viewport would cover the image and the desktop, and its edge shows as a line on a
     light terminal. The wrapper paints the background. */
  [data-terminal] :global(.xterm .xterm-viewport) {
    background-color: transparent;
  }
  /* Large text pushes the first row out of sight; there is nothing to scroll here. */
  [data-terminal] :global(.xterm .scrollbar) {
    display: none;
  }
</style>
