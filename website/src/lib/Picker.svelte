<script lang="ts">
  import type { Art } from "$lib/appearance";
  import { artImage } from "$lib/components/art/art-image";
  import Shuffle from "@lucide/svelte/icons/shuffle";
  import ArtCanvas from "./ArtCanvas.svelte";
  import { ARTS, nameOf, scene } from "./scene.svelte";

  let { small = false }: { small?: boolean } = $props();

  let thumbs = $state.raw<Partial<Record<Art, HTMLImageElement>>>({});

  function surprise(e: MouseEvent): void {
    const others = ARTS.filter((a) => a !== scene.art);
    scene.pick(others[Math.floor(Math.random() * others.length)], e);
  }

  /** One after the other once the tiles come near, so drawing them never holds up the page. */
  function fill(dark: boolean) {
    return (grid: HTMLElement) => {
      let current = true;
      const watch = new IntersectionObserver(
        async ([e]) => {
          if (!e.isIntersecting) return;
          watch.disconnect();
          for (const art of ARTS) {
            const image = await artImage(art, dark);
            await new Promise(requestAnimationFrame);
            if (!current) return;
            thumbs = { ...thumbs, [art]: image };
          }
        },
        { rootMargin: "400px" },
      );
      watch.observe(grid);
      return () => {
        current = false;
        watch.disconnect();
      };
    };
  }
</script>

<div class={["grid", { small }]} role="group" aria-label="Backdrop" {@attach fill(scene.dark)}>
  {#each ARTS as art (art)}
    <button type="button" aria-pressed={scene.art === art} aria-label={nameOf(art)} onclick={(e) => scene.pick(art, e)}>
      <span class="tile"><ArtCanvas image={thumbs[art] ?? null} /></span>
      {#if !small}<span class="name">{nameOf(art)}</span>{/if}
    </button>
  {/each}
  {#if !small}
    <button type="button" class="any" onclick={surprise}><span class="tile"><Shuffle size={20} />Surprise me</span></button>
  {/if}
</div>

<style>
  .grid {
    display: grid;
    /* 22 arts and a tile of two: 24 cells, so every row is full. */
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 18px 14px;
  }
  .small {
    grid-template-columns: repeat(5, 1fr);
    gap: 10px;
  }
  button {
    display: grid;
    gap: 8px;
    padding: 0;
    border: 0;
    border-radius: 14px;
    background: none;
    color: var(--color-ink-2);
    font: inherit;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
  }
  .tile {
    display: block;
    height: 112px;
    overflow: hidden;
    border-radius: 14px;
    background: var(--color-paper-2);
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.1),
      0 10px 24px -14px rgb(0 0 0 / 0.7);
    transition:
      transform 320ms var(--spring),
      box-shadow 200ms;
  }
  .tile :global(canvas) {
    transition:
      opacity 500ms,
      scale 700ms var(--ease);
  }
  .small .tile {
    height: 46px;
    border-radius: 9px;
  }
  .any {
    grid-column: span 2;
  }
  .any .tile {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    background: var(--panel);
    box-shadow: var(--panel-edge);
    color: var(--color-ink);
    font-size: 16px;
    font-weight: 600;
  }
  .name {
    padding-left: 2px;
  }
  button:hover .tile {
    transform: translateY(-4px);
  }
  button:hover .tile :global(canvas) {
    scale: 1.12;
  }
  button:active .tile {
    transform: scale(0.96);
  }
  [aria-pressed="true"] {
    color: var(--color-ink);
    font-weight: 600;
  }
  [aria-pressed="true"] .tile {
    box-shadow:
      0 0 0 2px var(--color-paper),
      0 0 0 4px var(--color-accent);
  }
  @media (max-width: 900px) {
    .grid:not(.small) {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
  @media (max-width: 600px) {
    .grid:not(.small) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .tile {
      height: 72px;
    }
  }
</style>
