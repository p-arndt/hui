// What ties the window to the desktop around it: the last run's tabs, hosts named on the command
// line or picked in the picker, the system-wide shortcut and the tray icon.
import { untrack } from "svelte";
import { toast } from "svelte-sonner";
import { DesktopService, type LaunchState, type OpenRequest } from "$bindings/hui/services/index";
import { onDesktopOpen, onDesktopShown, onPickerAsk } from "$lib/events";
import { focusContent, keys } from "$lib/keys.svelte";
import { PICKER_ID } from "$lib/keybindings-file";
import type { PickerData } from "$lib/picker";
import { packSession, unpackSession } from "$lib/session";
import { appearance } from "$lib/state/appearance.svelte";
import { loginStart } from "$lib/state/login-start.svelte";
import { settings } from "$lib/state/settings.svelte";
import { settingsFile } from "$lib/state/settings-file.svelte";
import { newTabId, ws } from "$lib/state/workspace.svelte";
import { addressOf } from "$lib/status";
import { errMsg } from "$lib/utils";

const SESSION_KEY = "hui.session";

/** Call once, when the settings and the hosts are loaded. */
export async function startDesktop(): Promise<void> {
  let markShown = () => {};
  const shown = new Promise<void>((done) => (markShown = done));
  let markRestored = () => {};
  const restored = new Promise<void>((done) => (markRestored = done));

  onDesktopShown(markShown);
  onDesktopOpen((r) => void restored.then(() => go(r)));
  onPickerAsk(pickerData);
  void loginStart.load();

  let launch: LaunchState = { hidden: false, open: null };
  try {
    launch = await DesktopService.Ready();
  } catch (e) {
    toast.error("Could not read what hui was started with", { description: errMsg(e) });
  }

  $effect.root(() => {
    $effect(() => {
      void DesktopService.SetBackground(settings.keepRunning);
    });
    $effect(() => {
      DesktopService.SetShortcuts([...keys.keysOf(PICKER_ID)]).catch((e) =>
        toast.error("The system-wide shortcut does not work", { description: errMsg(e) }),
      );
    });
  });

  // Started at login: connecting now would ask for passwords in a window nobody sees.
  if (launch.hidden) await shown;
  const keep = sessionKeeper();
  keep();
  markRestored();
  if (launch.open) go(launch.open);
  $effect.root(() => {
    $effect(keep);
  });
}

/**
 * Brings the last run's tabs back once, then saves the open ones each time it is called. Until
 * settings.json and the hosts are read it does neither: the saved tabs must survive that.
 */
export function sessionKeeper(): () => void {
  let due = true;
  return () => {
    if (!settingsFile.loaded) return;
    if (!settings.restoreTabs) {
      due = false;
      return;
    }
    if (!ws.hosts.length) return;
    untrack(() => {
      if (due && !ws.tabs.length) restoreSession();
    });
    due = false;
    localStorage.setItem(SESSION_KEY, JSON.stringify(packSession(ws)));
  };
}

function restoreSession(): void {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null");
    const session = unpackSession(raw, new Set(ws.hosts.map((h) => h.alias)), newTabId);
    if (session) ws.restore(session);
  } catch (e) {
    toast.error("Could not bring back the last tabs", { description: errMsg(e) });
  }
}

function go(r: OpenRequest): void {
  if (r.tab && ws.tabs.some((t) => t.id === r.tab)) ws.activate(r.tab);
  else if (!ws.hosts.some((h) => h.alias === r.alias)) {
    toast.error(`No host is called ${r.alias}`);
    return;
  } else if (r.mode === "shell") void ws.openShell(r.alias);
  else if (r.mode === "files") void ws.openFiles(r.alias);
  else ws.resume(r.alias);
  focusContent();
}

function pickerData(): PickerData {
  return {
    items: [
      ...ws.hostsByUse.map((h) => ({
        kind: "Hosts" as const,
        alias: h.alias,
        label: h.alias,
        detail: addressOf(h, false),
        status: ws.statuses[h.alias],
      })),
      ...ws.tabs.map((t) => ({
        kind: "Open tabs" as const,
        alias: t.alias,
        label: t.title,
        // An editor tab's title is only the file name.
        detail: [t.title.startsWith(t.alias) ? "" : t.alias, t.cwd ?? t.path].filter(Boolean).join("  "),
        tab: t.id,
        tabKind: t.kind,
      })),
    ],
    look: { dark: settings.theme === "dark", os2: settings.theme === "os2", background: appearance.shownBackground },
  };
}
