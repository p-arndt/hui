<script lang="ts">
  // The scene behind the page: sharp behind the hero and the picker, elsewhere only its light.
  import { AMBIENT, paintAmbient } from "$lib/components/art/ambient";
  import ArtCanvas from "./ArtCanvas.svelte";
  import { live } from "./life";
  import { calm, scene } from "./scene.svelte";

  let layer = $state<HTMLElement>();
  let clear = $state(true);
  let size = $state(0);

  const light = (image: HTMLImageElement | null, dark: boolean) => (canvas: HTMLCanvasElement) => {
    if (image) paintAmbient(canvas, image, dark ? 1.5 : 1.4);
  };

  /** Only while it can be seen, and only where motion is welcome. */
  const life = (on: boolean, _size: number) => (canvas: HTMLCanvasElement) => {
    if (on && scene.image && !calm()) return live(canvas, scene.art, scene.dark);
  };

  $effect(() => {
    const shown = new Set<Element>();
    const watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries) shown[e.isIntersecting ? "add" : "delete"](e.target);
        clear = shown.size > 0;
      },
      { rootMargin: "-35% 0px -35% 0px" },
    );
    for (const el of document.querySelectorAll("[data-clear]")) watch.observe(el);
    return () => watch.disconnect();
  });

  // The art leans a little after the pointer.
  $effect(() => {
    if (!layer || calm() || !matchMedia("(pointer: fine)").matches) return;
    const el = layer;
    let [x, y, toX, toY, frame] = [0, 0, 0, 0, 0];
    const step = () => {
      x += (toX - x) * 0.06;
      y += (toY - y) * 0.06;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      frame = Math.abs(toX - x) + Math.abs(toY - y) > 0.1 ? requestAnimationFrame(step) : 0;
    };
    const lean = (e: PointerEvent) => {
      toX = (0.5 - e.clientX / innerWidth) * 26;
      toY = (0.5 - e.clientY / innerHeight) * 18;
      frame ||= requestAnimationFrame(step);
    };
    addEventListener("pointermove", lean, { passive: true });
    return () => {
      removeEventListener("pointermove", lean);
      cancelAnimationFrame(frame);
    };
  });
</script>

<svelte:window bind:innerWidth={size} />

<div class="backdrop" aria-hidden="true">
  <canvas class="light" width={AMBIENT.width} height={AMBIENT.height} {@attach light(scene.image, scene.dark)}></canvas>
  <div class={["sharp", { clear }]}>
    <div class="layer" bind:this={layer}><ArtCanvas image={scene.image} /></div>
    <canvas class="life" {@attach life(clear, size)}></canvas>
    <div class="foot"></div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    background: var(--color-paper);
  }
  .backdrop > *,
  .sharp > * {
    position: absolute;
  }
  .light {
    width: 100%;
    height: 100%;
    opacity: 0.42;
    transform: scaleX(-1);
  }
  .sharp {
    inset: 0;
    opacity: 0;
    transition: opacity 700ms ease;
  }
  .clear {
    opacity: 1;
  }
  .layer {
    inset: -20px;
    will-change: transform;
  }
  /* The arts have their motif on the left, where the app has its sidebar. Here the words are there. */
  .layer :global(canvas) {
    transform: scaleX(-1);
  }
  .life {
    width: 100%;
    height: 100%;
  }
  .foot {
    inset: 0;
    background:
      linear-gradient(to right, color-mix(in oklab, var(--color-paper) 82%, transparent), transparent 70%),
      linear-gradient(to top, var(--color-paper), transparent 60%);
  }
</style>
