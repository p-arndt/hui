// The "What's new" dialog, which opens by itself once after an update unless that is turned off.

const SEEN_KEY = "hui.seenVersion";
/** Stands for a version from before hui kept track of it. */
const UNKNOWN = "0";

class WhatsNew {
  open = $state(false);
  /** The version that ran before the update, "" when there was none to tell about. */
  since = $state("");

  /**
   * Call once at start. usedBefore tells an update from a first start when no version was kept yet;
   * show is the user's setting.
   */
  greet(version: string, usedBefore: boolean, show: boolean): void {
    if (version === "dev") return;
    const seen = localStorage.getItem(SEEN_KEY) ?? (usedBefore ? UNKNOWN : version);
    localStorage.setItem(SEEN_KEY, version);
    if (seen === version) return;
    this.since = seen;
    this.open = show;
  }
}

export const whatsNew = new WhatsNew();
