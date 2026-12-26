<script lang="ts">
  // An image from the server: fitted into the pane or at its own size, on a checkerboard that shows
  // what is transparent. Always an <img>: an SVG is untrusted, and scripts do not run in one there.
  import * as ToggleGroup from "$lib/components/ui/toggle-group";
  import { humanSize } from "./format";
  import { imageLabel, type ShownImage } from "./image";

  let { image, name, onbroken }: { image: ShownImage; name: string; onbroken: () => void } = $props();

  let zoom = $state("fit");
  let natural = $state<{ w: number; h: number } | null>(null);
</script>

<div class="absolute inset-0 flex flex-col">
  <div class="min-h-0 flex-1 overflow-auto p-4 {zoom === 'fit' ? 'grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center' : 'flex'}">
    <!-- Not draggable: dropped on the window, the image's URL would open as a page of its own. -->
    <img
      src={image.url}
      alt={name}
      draggable="false"
      class="checkerboard {zoom === 'fit' ? 'max-h-full max-w-full' : 'm-auto max-w-none shrink-0'}"
      onload={(e) => {
        const img = e.currentTarget as HTMLImageElement;
        natural = { w: img.naturalWidth, h: img.naturalHeight };
      }}
      onerror={onbroken}
    />
  </div>
  <div class="relative flex h-9 shrink-0 items-center gap-2 px-3 before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-foreground/6">
    <span class="measured truncate text-[11px] text-muted-foreground">
      {#if natural && natural.w > 0}{natural.w} × {natural.h} px ·{/if}
      {humanSize(image.size)} · {imageLabel(image.mime)}
    </span>
    <!-- The setter drops the empty value that a click on the active item sends. -->
    <ToggleGroup.Root
      type="single"
      size="sm"
      class="ml-auto"
      aria-label="Zoom"
      bind:value={() => zoom, (v) => v && (zoom = v)}
    >
      <ToggleGroup.Item value="fit" class="h-6 text-xs">Fit</ToggleGroup.Item>
      <ToggleGroup.Item value="actual" class="h-6 text-xs">100 %</ToggleGroup.Item>
    </ToggleGroup.Root>
  </div>
</div>

<style>
  .checkerboard {
    background: repeating-conic-gradient(color-mix(in oklab, var(--foreground) 9%, transparent) 0 25%, transparent 0 50%) 0 0 / 16px 16px;
  }
</style>
