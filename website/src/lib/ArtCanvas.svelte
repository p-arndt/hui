<script lang="ts">
  // An art drawn as large as it is shown, filling the box from its top.
  import { ART_HEIGHT, ART_WIDTH } from "$lib/backdrop-art";

  let { image, class: klass = "" }: { image: HTMLImageElement | null; class?: string } = $props();

  /** Beyond this the arts gain nothing, and their blurs get expensive. */
  const MAX_WIDTH = 2200;

  const draw = (picture: HTMLImageElement | null) => (canvas: HTMLCanvasElement) => {
    if (!picture) return;
    const shown = Math.max(canvas.clientWidth, (canvas.clientHeight * ART_WIDTH) / ART_HEIGHT) || ART_WIDTH;
    canvas.width = Math.min(MAX_WIDTH, Math.round(shown * devicePixelRatio));
    canvas.height = Math.round((canvas.width * ART_HEIGHT) / ART_WIDTH);
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  };
</script>

<canvas class={[klass, { ready: image }]} aria-hidden="true" {@attach draw(image)}></canvas>

<style>
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: left top;
    opacity: 0;
    transition: opacity 900ms;
  }
  .ready {
    opacity: 1;
  }
</style>
