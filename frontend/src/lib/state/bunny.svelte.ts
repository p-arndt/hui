// The easter egg's bunny: let out from Settings → About, it hops along the bottom of the window
// until it leaves on the right. App.svelte renders it while `out` is true.
import { toast } from "svelte-sonner";
import { ws } from "$lib/state/workspace.svelte";

const GOODBYES = [
  { title: "hop, hop, hui 🐇", description: "You found the bunny. It found your servers first." },
  { title: "🐇 back again", description: "Every ssh session is just a very determined hop." },
  { title: "🐇🐇 two bunnies now", description: "That is how it starts. Please close a few tabs." },
  { title: "🥕", description: "The bunny accepts this tribute and returns to your terminals." },
];

class Bunny {
  out = $state(false);
  /** How often it was petted on its current run; the goodbye mentions it. */
  pets = 0;
  #runs = 0;

  /** Lets the bunny out (once at a time). Under reduced motion it only says hello. */
  release(): void {
    if (this.out) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return this.#goodbye();
    // Clear the stage: it lives at the bottom of the window, not inside the dialog.
    ws.settingsOpen = false;
    this.pets = 0;
    this.out = true;
  }

  /** Called by the bunny once it has hopped off screen. */
  gone(): void {
    this.out = false;
    this.#goodbye();
  }

  #goodbye(): void {
    const g = GOODBYES[this.#runs++ % GOODBYES.length];
    const description = this.pets > 0 ? `Petted ${this.pets}× — it liked that.` : g.description;
    toast(g.title, { description });
  }
}

export const bunny = new Bunny();
