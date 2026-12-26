<script lang="ts">
  // The highlight behind the picked option of a list; it glides to the next one instead of jumping.
  // It measures the option, so it works for rows, for wrapping pills and across headings. The list is relative.
  let { list, picked, layout, ring }: {
    list: HTMLElement | null;
    /** Names the picked option; a new value moves the highlight. */
    picked: string;
    /** Anything that can move the options. */
    layout: unknown;
    /** The keyboard is in the list. */
    ring: boolean;
  } = $props();

  let box = $state<{ x: number; y: number; w: number; h: number } | null>(null);

  function measure(): void {
    const o = list?.querySelector<HTMLElement>("[role=option][aria-selected=true]");
    box = o ? { x: o.offsetLeft, y: o.offsetTop, w: o.offsetWidth, h: o.offsetHeight } : null;
  }

  // Effects run after the DOM is up to date, so the option is already where it belongs.
  $effect(() => {
    void picked;
    void layout;
    measure();
  });

  $effect(() => {
    if (!list) return;
    const o = new ResizeObserver(measure);
    o.observe(list);
    return () => o.disconnect();
  });
</script>

{#if box}
  <span
    class={[
      "pointer-events-none absolute top-0 left-0 rounded-full bg-white/70 shadow-(--shadow-raise) transition-[transform,width,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none dark:bg-white/10",
      ring && "ring-[1.5px] ring-signal/60 ring-inset",
    ]}
    style:transform="translate({box.x}px, {box.y}px)"
    style:width="{box.w}px"
    style:height="{box.h}px"
    aria-hidden="true"
  ></span>
{/if}
