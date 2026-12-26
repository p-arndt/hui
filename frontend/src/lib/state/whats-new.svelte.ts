// The "What's new" dialog, and the one toast that points to it after an update.
import { toast } from "svelte-sonner";

const SEEN_KEY = "hui.seenVersion";
/** Stands for a version from before hui kept track of it. */
const UNKNOWN = "0";

class WhatsNew {
  open = $state(false);
  /** The version that ran before the update, "" when there was none to tell about. */
  since = $state("");

  /** Call once at start. usedBefore tells an update from a first start when no version was kept yet. */
  greet(version: string, usedBefore: boolean): void {
    if (version === "dev") return;
    const seen = localStorage.getItem(SEEN_KEY) ?? (usedBefore ? UNKNOWN : version);
    localStorage.setItem(SEEN_KEY, version);
    if (seen === version) return;
    this.since = seen;
    toast.success(`hui is now ${version}`, {
      duration: 20_000,
      action: { label: "What's new", onClick: () => (this.open = true) },
    });
  }
}

export const whatsNew = new WhatsNew();
