// The arts as pictures. An <svg> in the page is styled by it: every change of the accent, the theme or an
// inherited cursor made WebKit draw all of them again, a quarter of a second with the background picker open.
import { flushSync, mount, unmount } from "svelte";
import type { Art } from "$lib/appearance";
import ArtSvg from "./ArtSvg.svelte";

const images = new Map<string, Promise<HTMLImageElement>>();

/** The art as an image that scales without loss; drawn once, then kept. */
export function artImage(variant: Art, dark: boolean): Promise<HTMLImageElement> {
  const key = `${variant}:${dark}`;
  let image = images.get(key);
  if (!image) {
    image = load(variant, dark);
    images.set(key, image);
  }
  return image;
}

async function load(variant: Art, dark: boolean): Promise<HTMLImageElement> {
  const target = document.createElement("div");
  const svg = mount(ArtSvg, { target, props: { variant, dark } });
  flushSync();
  const text = new XMLSerializer().serializeToString(target.querySelector("svg")!);
  void unmount(svg);
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(text)}`;
  await image.decode();
  return image;
}
