// Whether hui starts at login. The system keeps this, not settings.json, so it is read from there.
import { toast } from "svelte-sonner";
import { DesktopService } from "$bindings/hui/services/index";
import { errMsg } from "$lib/utils";

class LoginStart {
  on = $state(false);

  async load(): Promise<void> {
    // Not supported on this platform reads as off.
    this.on = await DesktopService.StartsAtLogin().catch(() => false);
  }

  async set(on: boolean): Promise<void> {
    try {
      await DesktopService.SetStartAtLogin(on);
    } catch (e) {
      toast.error("Could not change start at login", { description: errMsg(e) });
    }
    await this.load();
  }
}

export const loginStart = new LoginStart();
