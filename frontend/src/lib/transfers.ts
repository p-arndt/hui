// How transfers read in the UI.
import type { Transfer } from "$bindings/hui/services/index";

/** A transfer that was stopped by the user (the backend reports it as an error "cancelled"). */
export function isCancelled(t: Transfer): boolean {
  return t.finished && /cancelled/i.test(t.error ?? "");
}

/** How a transfer's direction reads: the noun ("Upload") and the running form ("Uploading"). */
export function transferWords(t: Transfer): [noun: string, running: string] {
  if (t.direction === "upload") return ["Upload", "Uploading"];
  if (t.direction === "copy") return ["Copy", "Copying"];
  return ["Download", "Downloading"];
}
