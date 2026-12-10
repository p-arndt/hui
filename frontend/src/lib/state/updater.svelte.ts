// App updates. A quiet check runs at start and every few hours; a found version shows a
// chip in the title bar and a toast once. A manual check (palette, settings) opens the
// dialog and reports every outcome.
import { toast } from "svelte-sonner";
import { UpdateService, type UpdateStatus } from "$bindings/hui/services/index";
import { errMsg } from "$lib/state/workspace.svelte";

/** hui often stays open for days; look again now and then. */
const RECHECK_MS = 4 * 60 * 60 * 1000;

class Updater {
  /** The running version, "" until loaded, "dev" for a source build. */
  version = $state("");
  open = $state(false);
  /** What is running right now, null when idle. */
  phase = $state<"checking" | "installing" | "restarting" | null>(null);
  status = $state<UpdateStatus | null>(null);
  error = $state("");
  message = $state("");
  /** Versions already announced by a toast, so a re-check does not repeat it. */
  #announced = new Set<string>();

  get busy(): boolean {
    return this.phase !== null;
  }

  get isDev(): boolean {
    return this.version === "dev";
  }

  /** The version that can be installed, if any. */
  get available(): string | null {
    return this.status?.available || this.status?.installed ? this.status.latest : null;
  }

  /** Loads the version, then checks quietly now and every few hours. Returns the cleanup. */
  start(): () => void {
    let timer: ReturnType<typeof setInterval> | undefined;
    void UpdateService.Version().then((v) => {
      this.version = v;
      if (this.isDev) return;
      void this.checkQuietly();
      timer = setInterval(() => void this.checkQuietly(), RECHECK_MS);
    });
    return () => clearInterval(timer);
  }

  /** Check and show the result, whatever it is. */
  async checkForUpdates(): Promise<void> {
    this.open = true;
    this.error = "";
    this.message = "";
    if (this.isDev) {
      this.message = "Development build — updates apply to released versions only.";
      return;
    }
    this.phase = "checking";
    try {
      this.status = await UpdateService.Check();
      if (!this.available) this.message = `You are up to date (hui ${this.status.current}).`;
    } catch (e) {
      this.error = errMsg(e);
    } finally {
      this.phase = null;
    }
  }

  /** Check without a dialog; offline, failing or dev builds stay silent. */
  async checkQuietly(): Promise<void> {
    if (this.isDev || this.busy) return;
    try {
      const status = await UpdateService.Check();
      if (this.open) return;
      this.status = status;
      if (status.available) this.#announce(status.latest);
    } catch {
      // The manual check reports errors; a background one should not nag.
    }
  }

  #announce(version: string): void {
    if (this.#announced.has(version)) return;
    this.#announced.add(version);
    toast.info(`hui ${version} is available`, {
      description: "Install it now or later from the title bar.",
      duration: 20_000,
      action: { label: "Install", onClick: () => (this.open = true) },
    });
  }

  /** Installs the update (once) and restarts into it. */
  async install(): Promise<void> {
    if (this.busy) return;
    this.error = "";
    try {
      if (!this.status?.installed) {
        this.phase = "installing";
        this.status = await UpdateService.Install();
      }
      this.phase = "restarting";
      await UpdateService.Restart();
    } catch (e) {
      this.error = errMsg(e);
      this.phase = null;
    }
  }
}

export const updater = new Updater();
