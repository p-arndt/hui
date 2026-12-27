<script lang="ts">
  // The scene behind the window. It moves only while the page in front lets it through.
  import ArtCanvas from "./ArtCanvas.svelte";
  import { live } from "./life";
  import { calm, scene } from "./scene.svelte";

  let { clear }: { clear: boolean } = $props();
  let layer = $state<HTMLElement>();
  let size = $state(0);

  /** Only while it can be seen, and only where motion is welcome. */
  const life = (on: boolean, _size: number) => (canvas: HTMLCanvasElement) => {
    if (on && scene.image && !calm()) return live(canvas, scene.art, scene.dark);
  };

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
    <div class="layer" bind:this={layer}><ArtCanvas image={scene.image} /></div>
    <canvas class="life" {@attach life(clear, size)}></canvas>
    <div class="foot"></div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    background: var(--color-paper);
  }
  .backdrop > * {
    position: absolute;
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
      linear-gradient(to right, color-mix(in oklab, var(--color-paper) 74%, transparent), transparent 60%),
      linear-gradient(to top, color-mix(in oklab, var(--color-paper) 85%, transparent), transparent 55%);
  }
</style>
