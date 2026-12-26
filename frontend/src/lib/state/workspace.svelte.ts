// The store for the workspace: hosts, connections, tabs and groups, transfers and the overlays
// (palette, settings, dialogs). Components read fields and call methods. Tunnels have their own
// store (tunnels.svelte.ts); this one tells it about connections and host renames and deletes.
import { tick, untrack } from "svelte";
import { toast } from "svelte-sonner";
import { onAuthPrompt, onConn, onTransfer, onTunnel, onWake } from "$lib/events";
import { Reconnector, type StopKind } from "$lib/state/reconnect";
import { settings, type TabColor } from "$lib/state/settings.svelte";
import { tunnels } from "$lib/state/tunnels.svelte";
import {
  ConnStatus,
  HostService,
  OrderUpdate,
  SessionService,
  type AuthPrompt,
  type ConnEvent,
  type Host,
  type Transfer,
} from "$bindings/hui/services/index";
import { errMsg } from "$lib/utils";
import { basename, followCommandFor, hasControlChars, shq } from "$lib/remote";
import { isCancelled, transferWords } from "$lib/transfers";
import type { Session } from "$lib/session";
import {
  insertBeside,
  layoutId,
  leafIds,
  nextActive,
  pruneNode,
  type Group,
  type LayoutNode,
  type Side,
} from "$lib/state/layout-tree";

export type TabKind = "shell" | "editor" | "files" | "docker";

export interface Tab {
  /** Backend shell id for shell/editor tabs; a local id for files tabs. */
  id: string;
  /** Stays the same when id is swapped (connect, reconnect), so the tab's view is kept. */
  key?: string;
  kind: TabKind;
  alias: string;
  title: string;
  exited: boolean;
  /** Exited because the connection went, not by itself: a reconnect brings it back, unless it is a once tab. */
  lost?: boolean;
  /** Shell tabs: shown before the shell exists, while the host connects; id is still local. */
  connecting?: boolean;
  /** Restored from the last run and not connected yet; it wakes once it is shown. The id is still local. */
  asleep?: boolean;
  /** Shell tabs: the working directory reported by the remote shell (OSC 7), if known. */
  cwd?: string;
  /** Editor tabs: the file; files tabs: the directory shown. */
  path?: string;
  /** Files tabs: a file to select, asked for from outside; gone once the browser has taken it. */
  reveal?: string;
  /** Editor tabs: the command run (on the file, if any), rerun on reconnect; the editor when unset. */
  command?: string;
  /** The command changes something on the server: it never runs a second time by itself. */
  once?: boolean;
}

/** Whether a tab is a program on the server; the others only read and draw. */
const runs = (t: Tab) => t.kind === "shell" || t.kind === "editor";

export interface HostKeyPrompt {
  alias: string;
  hostname: string;
  fingerprint: string;
  keyType: string;
}

let localSeq = 0;
const localId = () => `local-${++localSeq}`;

const FIRST_GROUP = layoutId("group");

/** The toast that says a host is not coming back by itself; it goes once the host is dealt with. */
const stoppedToast = (alias: string) => `reconnect:${alias}`;

class Workspace {
  constructor() {
    tunnels.attach(this);
    $effect.root(() => {
      $effect(() => {
        const id = this.activeTab;
        if (id) this.recent = [id, ...this.recent.filter((x) => x !== id)].slice(0, 50);
      });
      $effect(() => {
        if (!settings.autoReconnect) untrack(() => this.reconnector.cancelAll());
      });
    });
  }

  /** Tab ids, the last used first. */
  private recent: string[] = [];

  hosts = $state<Host[]>([]);
  /** Folder names in manual order, empty folders included (hop's config). */
  folders = $state<string[]>([]);
  /** Each folder's jump host, by folder name; a folder without one is absent (hop's config). */
  folderJumps = $state<Record<string, string>>({});
  hostsLoaded = $state(false);
  /** Each host's connection: the backend's status, or "reconnecting" for a lost one being brought back. */
  statuses = $state<Record<string, string>>({});
  /** Last measured round trip per connected host, in ms. */
  latency = $state<Record<string, number>>({});
  selected = $state<string | null>(null);
  /** All tabs, in open order. Groups below only reference their ids. */
  tabs = $state<Tab[]>([]);
  groups = $state<Record<string, Group>>({ [FIRST_GROUP]: { id: FIRST_GROUP, tabIds: [], activeId: null } });
  layout = $state<LayoutNode>({ kind: "group", id: FIRST_GROUP });
  /** The group keystrokes and new tabs go to. Its active tab is ws.activeTab. */
  focusedId = $state(FIRST_GROUP);

  transfers = $state<Transfer[]>([]);

  authQueue = $state<AuthPrompt[]>([]);
  hostKey = $state<HostKeyPrompt | null>(null);

  // Overlays, so any component (and the palette) can open them.
  paletteOpen = $state(false);
  settingsOpen = $state(false);
  hostDialogOpen = $state(false);
  /** Host being edited in the host dialog; null = create a new one. */
  editing = $state<Host | null>(null);
  /** Host awaiting delete confirmation. */
  confirmDelete = $state<string | null>(null);
  /** Hosts whose connection was lost and not yet re-established or closed (see onConn). */
  private lostConns = new Set<string>();
  /** Of those, the ones that had tunnels: worth bringing back without any tab. */
  private lostTunnels = new Set<string>();
  /** Hosts someone tried to connect while they were being brought back: their tabs and tunnels are still due. */
  private due = new Set<string>();
  private reconnector = new Reconnector({
    retry: (alias) => SessionService.Retry(alias),
    abort: (alias) => void SessionService.CancelRetry(alias).catch(() => {}),
    waiting: (alias, on) => {
      if (on) this.statuses = { ...this.statuses, [alias]: "reconnecting" };
      else if (this.statuses[alias] === "reconnecting") this.statuses = { ...this.statuses, [alias]: ConnStatus.StatusLost };
    },
    restored: (alias) => {
      // The event that says so can still be on its way, and shells only open on a connected host.
      this.statuses = { ...this.statuses, [alias]: ConnStatus.StatusConnected };
      void this.reopenTabs(alias, true);
    },
    stopped: (alias, kind, error) => this.reconnectStopped(alias, kind, error),
  });
  sidebarOpen = $state(true);

  /**
   * Host keys to confirm, the one on screen (hostKey) first. then holds what each interrupted: two
   * tabs waking on one host share a prompt, and both go on once it is trusted.
   */
  private hostKeyQueue: (HostKeyPrompt & { then: (() => Promise<void>)[] })[] = [];

  /** The focused group's active tab. Everything outside the groups reads this one. */
  get activeTab(): string | null {
    return this.groups[this.focusedId]?.activeId ?? null;
  }

  readonly active = $derived(this.tabs.find((t) => t.id === this.activeTab) ?? null);
  /** The host the chrome talks about: the active tab's, otherwise the selected one. */
  readonly currentAlias = $derived(this.active?.alias ?? this.selected);
  readonly activeHost = $derived(this.hosts.find((h) => h.alias === this.currentAlias) ?? null);
  /** Where inside the host: the shell's working directory, or the file or folder shown. */
  readonly where = $derived(
    !this.active ? "" : this.active.kind === "shell" ? (this.active.cwd ?? "") : (this.active.path ?? ""),
  );

  /** Loads hosts and statuses and subscribes to backend events. Returns the cleanup fn. */
  init(): () => void {
    void this.reloadHosts();
    SessionService.Status()
      .then((s) => (this.statuses = { ...((s ?? {}) as Record<string, string>) }))
      .catch((e) => toast.error("Could not load session status", { description: errMsg(e) }));

    const offs = [
      onConn((e) => {
        const dialed = this.statuses[e.alias] === ConnStatus.StatusConnecting;
        this.statuses = { ...this.statuses, [e.alias]: e.status };
        if (e.status === ConnStatus.StatusLost && e.tunnels) this.lostTunnels.add(e.alias);
        else this.lostTunnels.delete(e.alias);
        if (e.status === ConnStatus.StatusLost) this.connectionLost(e, dialed);
        else toast.dismiss(stoppedToast(e.alias));
        if (e.status === ConnStatus.StatusIdle) this.reconnector.end(e.alias);
        if (e.status === ConnStatus.StatusConnected) this.due.delete(e.alias);
        if (e.status !== ConnStatus.StatusConnected) {
          const { [e.alias]: _, ...rest } = this.latency;
          this.latency = rest;
        }
        // A lost connection comes back through Reconnect, which restores what was running
        // (including tunnels stopped by hand staying stopped); start-on-connect is for a fresh connect.
        if (e.status === ConnStatus.StatusLost) this.lostConns.add(e.alias);
        else if (e.status === ConnStatus.StatusIdle) this.lostConns.delete(e.alias);
        if (e.status === ConnStatus.StatusConnected) {
          if (this.lostConns.delete(e.alias)) void tunnels.load(e.alias);
          else void tunnels.autoStart(e.alias);
        } else void tunnels.load(e.alias);
      }),
      onAuthPrompt((p) => (this.authQueue = [...this.authQueue, p])),
      onTunnel((t) => tunnels.update(t)),
      onTransfer((t) => {
        const i = this.transfers.findIndex((x) => x.id === t.id);
        this.transfers = i < 0 ? [...this.transfers, t] : this.transfers.map((x, j) => (j === i ? t : x));
        if (t.finished) {
          // A failed paste is toasted by the explorer that waits for it.
          if (t.error && !isCancelled(t) && t.direction !== "copy") toast.error(`${transferWords(t)[0]} of ${t.name} failed`, { description: t.error });
          setTimeout(() => (this.transfers = this.transfers.filter((x) => x.id !== t.id)), 2500);
        }
      }),
    ];

    // Latency for the status bar: one keepalive round trip per connected host.
    const timer = setInterval(() => void this.measureLatency(), 5000);

    const tryNow = () => this.reconnector.tryNow();
    offs.push(onWake(tryNow));
    window.addEventListener("online", tryNow);

    return () => {
      offs.forEach((off) => off());
      window.removeEventListener("online", tryNow);
      this.reconnector.cancelAll();
      clearInterval(timer);
    };
  }

  private async measureLatency(): Promise<void> {
    const connected = Object.entries(this.statuses)
      .filter(([, s]) => s === ConnStatus.StatusConnected)
      .map(([a]) => a);
    for (const alias of connected) {
      try {
        const ms = await SessionService.Latency(alias);
        this.latency = { ...this.latency, [alias]: ms };
      } catch {
        /* a failed ping shows up as a lost connection soon enough */
      }
    }
  }

  // ---------- hosts ----------

  /** Counts reloadHosts calls: only the latest may set the lists and prune. */
  private reloadSeq = 0;

  async reloadHosts(): Promise<void> {
    // A reload that started before a rename can answer after it: its lists still carry the old
    // name, and pruning by them would drop the settings the rename just moved to the new one.
    const seq = ++this.reloadSeq;
    try {
      const hosts = (await HostService.List()) ?? [];
      if (seq !== this.reloadSeq) return; // a newer reload owns the lists
      this.hosts = hosts;
      settings.pruneHostOpenWith(this.hosts.map((h) => h.alias));
      settings.pruneTunnelMeta(this.hosts.map((h) => h.alias));
      settings.pruneColors("hostColor", this.hosts.map((h) => h.alias));
      void tunnels.loadAll(this.hosts.map((h) => h.alias).filter((a) => !(a in tunnels.byHost)));
    } catch (e) {
      toast.error("Could not load hosts", { description: errMsg(e) });
    } finally {
      // Not from a stale reload: the list would read as empty until the newer one lands.
      if (seq === this.reloadSeq) this.hostsLoaded = true;
    }
    // Apart from the hosts, so a failure here costs only the empty folders, not the list.
    try {
      const folders = (await HostService.Folders()) ?? [];
      const folderJumps = ((await HostService.FolderJumps()) ?? {}) as Record<string, string>;
      if (seq !== this.reloadSeq) return;
      this.folders = folders;
      this.folderJumps = folderJumps;
      // Only after a good load: a failed one would otherwise wipe every folder's colour.
      settings.pruneColors("folderColor", this.folders);
    } catch (e) {
      toast.error("Could not load folders", { description: errMsg(e) });
    }
  }

  /** Saves a host and reloads. Errors propagate so the host dialog can show them inline. */
  async saveHost(h: Host, originalAlias: string): Promise<void> {
    await HostService.Save(h, originalAlias);
    if (originalAlias && originalAlias !== h.alias) {
      this.giveUp(originalAlias);
      if (this.selected === originalAlias) this.selected = h.alias;
      // The per-host "open with" lives in hui's settings, keyed by alias: it follows the rename.
      const own = settings.hostOpenWith[originalAlias];
      if (own) settings.setHostOpenWith(h.alias, own, originalAlias);
      settings.moveTunnelMeta(originalAlias, h.alias);
      const color = settings.hostColor[originalAlias];
      if (color) settings.setColor("hostColor", h.alias, color, originalAlias);
      tunnels.renamed(originalAlias, h.alias);
    }
    await this.reloadHosts();
    void tunnels.load(h.alias);
  }

  async deleteHost(alias: string): Promise<void> {
    try {
      await HostService.Delete(alias);
      this.giveUp(alias);
      settings.setHostOpenWith(alias, undefined);
      settings.moveTunnelMeta(alias, undefined);
      settings.setColor("hostColor", alias, undefined);
      tunnels.dropped(alias);
      if (this.selected === alias) this.selected = null;
      await this.reloadHosts();
      toast.success(`Deleted ${alias}`);
    } catch (e) {
      toast.error(`Could not delete ${alias}`, { description: errMsg(e) });
    }
  }

  /** Each host's folder by alias, so a tab's colour is a lookup, not a search of every host. */
  private folderByAlias = $derived(new Map(this.hosts.map((h) => [h.alias, h.group])));

  /** The colour that marks alias's tabs: its own, else its folder's; undefined for none. */
  colorOf(alias: string): TabColor | undefined {
    return settings.colorFor(alias, this.folderByAlias.get(alias));
  }

  async pin(alias: string, pinned: boolean): Promise<void> {
    try {
      await HostService.SetPinned(alias, pinned);
      await this.reloadHosts();
    } catch (e) {
      toast.error(`Could not update pin for ${alias}`, { description: errMsg(e) });
    }
  }

  /** Opens the host in VS Code Remote-SSH, in dir if given, else in the directory its shell
   *  stands in when known: the active tab's if that is a shell on the host, else any of its shells. */
  async openInVSCode(alias: string, dir?: string): Promise<void> {
    const shells = this.tabs.filter((t) => t.kind === "shell" && t.alias === alias && t.cwd);
    const tab = this.active && shells.includes(this.active) ? this.active : shells[0];
    try {
      await HostService.OpenInVSCode(alias, dir ?? tab?.cwd ?? "");
    } catch (e) {
      toast.error(`Could not open ${alias} in VS Code`, { description: errMsg(e) });
    }
  }

  // ---------- folders and manual order ----------

  /** Runs a folder or order change, then reloads; false (with a toast) when it failed. */
  private async hostChange(what: string, run: () => Promise<unknown>): Promise<boolean> {
    try {
      await run();
      return true;
    } catch (e) {
      toast.error(what, { description: errMsg(e) });
      return false;
    } finally {
      await this.reloadHosts();
    }
  }

  addFolder(name: string): Promise<boolean> {
    return this.hostChange("Could not create the folder", () => HostService.AddFolder(name));
  }

  renameFolder(oldName: string, newName: string): Promise<boolean> {
    return this.hostChange("Could not rename the folder", async () => {
      await HostService.RenameFolder(oldName, newName);
      // The colour lives in hui's settings, keyed by name: it follows the rename.
      const color = settings.folderColor[oldName];
      if (color) settings.setColor("folderColor", newName, color, oldName);
    });
  }

  /** Sets the jump host the folder's hosts go through unless they set their own; "" clears it. */
  setFolderJump(name: string, jump: string): Promise<boolean> {
    return this.hostChange("Could not set the folder's jump host", () => HostService.SetFolderJump(name, jump));
  }

  deleteFolder(name: string): Promise<boolean> {
    return this.hostChange("Could not delete the folder", async () => {
      await HostService.DeleteFolder(name);
      settings.setColor("folderColor", name, undefined);
    });
  }

  /** Writes a manual order; fields left out stay as they are. */
  applyOrder(u: { folders?: string[]; pinned?: string[]; groups?: Record<string, string[]> }): Promise<boolean> {
    return this.hostChange("Could not save the order", () =>
      // Fields left out arrive as empty lists, which change nothing.
      HostService.ApplyOrder(new OrderUpdate(u)),
    );
  }

  async importConfig(): Promise<void> {
    try {
      const n = await HostService.ImportSSHConfig();
      toast.success(`Imported ${n} host${n === 1 ? "" : "s"} from ~/.ssh/config`);
      await this.reloadHosts();
    } catch (e) {
      toast.error("Could not import SSH config", { description: errMsg(e) });
    }
  }

  editHost(host: Host | null): void {
    this.editing = host;
    this.hostDialogOpen = true;
  }

  select(alias: string | null): void {
    this.selected = alias;
  }

  /** Every host: connected ones first, then pinned, then the most used. */
  get hostsByUse(): Host[] {
    const rank = (h: Host) => (this.statuses[h.alias] === ConnStatus.StatusConnected ? 0 : 2) + (h.pinned ? 0 : 1);
    return [...this.hosts].sort(
      (a, b) => rank(a) - rank(b) || (b.visits ?? 0) - (a.visits ?? 0) || a.alias.localeCompare(b.alias),
    );
  }

  // ---------- connections ----------

  /** Dials under way, by alias: two tabs waking on one host share the connection attempt. */
  private dials = new Map<string, ReturnType<typeof SessionService.Connect>>();

  /**
   * Connects alias if needed. Returns false if the connection did not come up — including when a
   * host key must be trusted first; then `then` runs after the user trusts it.
   */
  async ensureConnected(alias: string, then: () => Promise<void>): Promise<boolean> {
    if (this.statuses[alias] === ConnStatus.StatusConnected) return true;
    // A host that was being brought back gets its tabs and tunnels back, whoever connects it.
    const back = this.takeOver(alias);
    try {
      const r = await this.dial(alias, () => (back ? SessionService.Reconnect(alias) : SessionService.Connect(alias)));
      if (r.kind === "hostkey") {
        this.askHostKey({ alias, hostname: r.hostname, fingerprint: r.fingerprint, keyType: r.keyType }, async () => {
          if (back) void this.reopenTabs(alias, true);
          await then();
        });
        return false;
      }
      if (back) void this.reopenTabs(alias, true);
      return true;
    } catch (e) {
      toast.error(`Could not connect to ${alias}`, { description: errMsg(e) });
      return false;
    }
  }

  /** Ends the retries for alias because the user connects it. True if its tabs and tunnels are to come back. */
  private takeOver(alias: string): boolean {
    if (this.reconnector.end(alias)) this.due.add(alias);
    return this.due.has(alias);
  }

  /** Leaves alias's lost connection alone. */
  private giveUp(alias: string): void {
    this.reconnector.cancel(alias);
    this.due.delete(alias);
  }

  /** Joins the connection attempt under way for alias, or starts one. */
  private dial(alias: string, start: () => ReturnType<typeof SessionService.Connect>): ReturnType<typeof SessionService.Connect> {
    let dial = this.dials.get(alias);
    if (!dial) {
      dial = start();
      this.dials.set(alias, dial);
      const done = () => this.dials.delete(alias);
      dial.then(done, done);
    }
    return dial;
  }

  private askHostKey(prompt: HostKeyPrompt, then: () => Promise<void>): void {
    const same = this.hostKeyQueue.find((p) => p.alias === prompt.alias && p.fingerprint === prompt.fingerprint);
    if (same) same.then.push(then);
    else this.hostKeyQueue.push({ ...prompt, then: [then] });
    this.nextHostKey();
  }

  private nextHostKey(): void {
    this.hostKey ??= this.hostKeyQueue[0] ?? null;
  }

  /** Called by the host key dialog's accept button. */
  async trustHostKey(): Promise<void> {
    if (!this.hostKey) return;
    const hk = this.hostKeyQueue.shift()!;
    this.hostKey = null;
    try {
      const r = await SessionService.ConnectTrusting(hk.alias, hk.fingerprint);
      if (r.kind !== "ok") {
        toast.error(`Host key for ${hk.alias} was not accepted`);
        return;
      }
    } catch (e) {
      toast.error("Could not trust host key", { description: errMsg(e) });
      return;
    } finally {
      // Not before: a double click on Trust would accept the next host's key unread.
      this.nextHostKey();
    }
    await Promise.all(hk.then.map((then) => then()));
  }

  dismissHostKey(): void {
    if (!this.hostKey) return;
    this.hostKeyQueue.shift();
    this.hostKey = null;
    // The dialog closes in between, so the next one opens with the focus on Cancel again.
    void tick().then(() => this.nextHostKey());
  }

  async disconnect(alias: string): Promise<void> {
    this.giveUp(alias);
    // Noted before the call: the event that a shell ended arrives before it returns.
    const cut = new Set(this.tabs.filter((t) => t.alias === alias && t.once && !t.exited).map((t) => t.id));
    try {
      await SessionService.Disconnect(alias);
      this.endShells(alias);
      this.tabs = this.tabs.map((t) => (cut.has(t.id) ? { ...t, lost: true } : t.alias === alias && t.lost && !t.once ? { ...t, lost: false } : t));
    } catch (e) {
      toast.error(`Could not disconnect from ${alias}`, { description: errMsg(e) });
    }
  }

  /** The host's connection is gone, and every shell on it with it. */
  private endShells(alias: string): void {
    this.tabs = this.tabs.map((t) =>
      t.alias === alias && runs(t) && !t.connecting && !t.asleep ? { ...t, exited: true } : t,
    );
  }

  /** dialed: an attempt to connect failed and left the host lost as before; whoever made it says so. */
  private connectionLost(e: ConnEvent, dialed: boolean): void {
    const { alias } = e;
    const cut = new Set(e.shells ?? []);
    this.endShells(alias);
    this.tabs = this.tabs.map((t) => (cut.has(t.id) ? { ...t, lost: true } : t));
    // Nothing of the connection in use: there is nothing to bring back, and a server that hangs up
    // after the last `exit` must not get that shell opened again.
    // One already being brought back stays so: its attempt has to learn that the connection went again.
    const inUse =
      this.reconnector.has(alias) || !!e.tunnels || this.tabs.some((t) => t.alias === alias && ((t.lost && !t.once) || (!runs(t) && !t.asleep)));
    if (settings.autoReconnect && inUse) {
      this.reconnector.start(alias);
      return;
    }
    if (dialed) return;
    toast.error(`Connection to ${alias} lost`, {
      description: e.error || undefined,
      action: { label: "Reconnect", onClick: () => void this.reconnect(alias) },
      duration: 10000,
    });
  }

  private reconnectStopped(alias: string, kind: StopKind, error: string): void {
    const [title, description] = {
      answer: [`${alias} needs you to log in again`, "The connection was lost, and the server asks for a password or code."],
      hostkey: [`Not reconnecting to ${alias}`, "Its host key is unknown or has changed."],
      denied: [`${alias} refused the login`, error],
      failed: [`Could not reconnect to ${alias}`, error],
    }[kind];
    toast.error(title, {
      id: stoppedToast(alias),
      description,
      action: { label: "Reconnect", onClick: () => void this.reconnect(alias) },
      duration: 30000,
    });
  }

  /** Whether a tab's program is about to come back, with the connection it was lost with. */
  returning(t: Tab): boolean {
    return !!t.lost && !t.once && this.statuses[t.alias] === "reconnecting";
  }

  /** Gives up on a lost connection that is being brought back; it stays lost. */
  stopReconnecting(alias: string): void {
    this.giveUp(alias);
  }

  /** Re-dials a lost host and reopens its exited shell tabs in place. */
  async reconnect(alias: string): Promise<void> {
    this.takeOver(alias);
    try {
      const r = await this.dial(alias, () => SessionService.Reconnect(alias));
      if (r.kind === "hostkey") {
        this.askHostKey({ alias, hostname: r.hostname, fingerprint: r.fingerprint, keyType: r.keyType }, () =>
          this.reopenTabs(alias),
        );
        return;
      }
      await this.reopenTabs(alias);
      toast.success(`Reconnected to ${alias}`);
    } catch (e) {
      toast.error(`Could not reconnect to ${alias}`, { description: errMsg(e) });
    }
  }

  /** Tabs whose program is being started again, so two reconnects at once do not start it twice. */
  private reviving = new Set<string>();

  /** Reopens alias's exited tabs, or with lostOnly just those the lost connection took down. */
  private async reopenTabs(alias: string, lostOnly = false): Promise<void> {
    // Only the first shell gets the startup command: N tabs attaching one tmux session would mirror it.
    // A new shell opening on the same connection types it itself.
    let startupTyped = lostOnly && this.tabs.some((t) => t.alias === alias && t.kind === "shell" && t.connecting);
    for (const tab of this.tabs.filter((t) => t.alias === alias && t.exited && runs(t) && !t.once && !t.connecting)) {
      if ((lostOnly && !tab.lost) || this.reviving.has(tab.id)) continue;
      const startup = tab.kind === "shell" && !startupTyped;
      if (startup) startupTyped = true;
      this.reviving.add(tab.id);
      try {
        await this.revive(tab, startup);
      } catch (e) {
        // Lost once more: the next reconnect brings the tab back.
        if (lostOnly && this.statuses[alias] !== ConnStatus.StatusConnected) return;
        toast.error(`Could not reopen a tab on ${alias}`, { description: errMsg(e) });
      } finally {
        this.reviving.delete(tab.id);
      }
    }
  }

  /** Runs a shell or editor tab's program again, in its directory, and points the tab at it. */
  private async revive(tab: Tab, startup: boolean): Promise<void> {
    const { alias } = tab;
    const id =
      tab.kind === "editor" && (tab.command || tab.path)
        ? await SessionService.OpenCommand(alias, tab.command ?? `${settings.editor} ${shq(tab.path ?? "")}`, 120, 32)
        : await SessionService.OpenShell(alias, 120, 32);
    // Closed while it was connecting: the shell has nowhere to go.
    if (!this.tabs.some((t) => t.id === tab.id)) {
      SessionService.CloseShell(id).catch(() => {});
      return;
    }
    if (tab.kind === "shell" && tab.cwd && !hasControlChars(tab.cwd)) {
      const cd = `cd -- ${shq(tab.cwd)}`;
      // A woken tab starts on an empty screen; a reconnected one keeps what it showed.
      await SessionService.Write(id, tab.asleep ? ` ${cd} && clear\r` : `${cd}\r`);
    }
    if (startup) await this.typeStartupCommand(alias, id);
    this.swapId(tab.id, id, { exited: false, lost: false, asleep: false, connecting: false });
  }

  // ---------- the last run's tabs ----------

  /** Puts back the tabs and splits of the last run. They connect as they are shown (see wake). */
  restore(s: Session): void {
    this.tabs = s.tabs;
    this.groups = s.groups;
    this.layout = s.layout;
    this.focusedId = s.focusedId;
    this.selected = this.active?.alias ?? this.selected;
  }

  /** Connects a restored tab. On failure it stays asleep, with a button to try again. */
  async wake(id: string): Promise<void> {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab?.asleep || tab.connecting) return;
    // As on reconnect, only a host's first shell gets the startup command.
    const startup =
      tab.kind === "shell" &&
      !this.tabs.some((t) => t.alias === tab.alias && t.kind === "shell" && !t.exited && (!t.asleep || t.connecting));
    this.patch(id, { connecting: true });
    if (!(await this.ensureConnected(tab.alias, () => this.wake(id)))) {
      this.patch(id, { connecting: false });
      return;
    }
    if (!runs(tab)) {
      this.patch(id, { asleep: false, connecting: false });
      return;
    }
    try {
      await this.revive(tab, startup);
    } catch (e) {
      this.patch(id, { connecting: false });
      toast.error(`Could not reopen a tab on ${tab.alias}`, { description: errMsg(e) });
    }
  }

  // ---------- tabs ----------

  private title(alias: string, kind: TabKind, path?: string): string {
    if (kind === "editor" && path) return basename(path);
    if (kind === "files" || kind === "docker") return `${alias} · ${kind}`;
    // The lowest free number, not a count: after closing a middle tab a count is already taken.
    const taken = new Set(this.tabs.filter((t) => t.alias === alias && t.kind === "shell").map((t) => t.title));
    if (!taken.has(alias)) return alias;
    let n = 2;
    while (taken.has(`${alias} (${n})`)) n++;
    return `${alias} (${n})`;
  }

  /** Adds a tab to the focused group, next to its active tab, like a browser. */
  private push(tab: Tab): void {
    const g = this.groups[this.focusedId];
    const prev = g.activeId;
    const at = g.tabIds.indexOf(prev ?? "");
    g.tabIds.splice(at < 0 ? g.tabIds.length : at + 1, 0, tab.id);
    g.activeId = tab.id;
    const flat = [...this.tabs];
    const fi = flat.findIndex((t) => t.id === prev);
    flat.splice(fi < 0 ? flat.length : fi + 1, 0, tab);
    this.tabs = flat;
  }

  /**
   * Opens alias the way it is set to open (settings.openWithFor): a new shell or its files.
   * other opens the one it is not set to, so both stay one key away.
   */
  open(alias: string, other = false): Promise<void> {
    const files = (settings.openWithFor(alias) === "files") !== other;
    return files ? this.openFiles(alias) : this.openShell(alias);
  }

  /** Goes to the last used tab of the kind alias opens with, or opens one. */
  resume(alias: string): void {
    const kind = settings.openWithFor(alias);
    const fits = this.tabs.filter((t) => t.alias === alias && t.kind === kind && !t.exited);
    const tab = this.recent.flatMap((id) => fits.find((t) => t.id === id) ?? [])[0] ?? fits[0];
    if (tab) this.activate(tab.id);
    else void this.open(alias);
  }

  /**
   * Opens a new shell on alias (connecting first), optionally starting in dir. The tab shows up
   * at once as a placeholder and takes the shell's id once it is open.
   */
  async openShell(alias: string, dir?: string): Promise<void> {
    const key = localId();
    this.push({ id: key, key, kind: "shell", alias, title: this.title(alias, "shell"), exited: false, connecting: true });
    this.selected = alias;
    if (!(await this.ensureConnected(alias, () => this.openShell(alias, dir)))) {
      this.removeTab(key);
      return;
    }
    let id: string | undefined;
    try {
      id = await SessionService.OpenShell(alias, 120, 32);
      // Closed while it was connecting: the shell has nowhere to go.
      if (!this.tabs.some((t) => t.id === key)) {
        SessionService.CloseShell(id).catch(() => {});
        return;
      }
      const host = this.hosts.find((h) => h.alias === alias);
      const requested = dir ?? host?.defaultDir;
      const unsafe = !!requested && hasControlChars(requested);
      const start = unsafe ? undefined : requested;
      if (unsafe) toast.warning("Not changing into a directory whose name holds control characters");
      if (start) await SessionService.Write(id, ` cd -- ${shq(start)} && clear\r`);
      // An explicit directory ("Open shell here") wins: a tmux attach would land elsewhere.
      if (dir === undefined) await this.typeStartupCommand(alias, id);
      this.swapId(key, id, { connecting: false, cwd: start || undefined });
    } catch (e) {
      if (id) SessionService.CloseShell(id).catch(() => {});
      this.removeTab(key);
      toast.error(`Could not open a shell on ${alias}`, { description: errMsg(e) });
    }
  }

  /**
   * Types the host's startup command into a fresh shell, after any cd: a line of its own, so
   * a missing directory does not skip it. Typed raw, a control character would act as a key,
   * so such a command is not typed at all.
   */
  private async typeStartupCommand(alias: string, id: string): Promise<void> {
    const cmd = this.hosts.find((h) => h.alias === alias)?.startupCommand?.trim();
    if (!cmd) return;
    if (hasControlChars(cmd)) {
      toast.warning("Not running a startup command that holds control characters");
      return;
    }
    // \x15 kills anything already on the line, as hop does.
    await SessionService.Write(id, `\x15 ${cmd}\r`);
  }

  /** Opens the file browser for alias in a tab (or focuses an existing one). */
  async openFiles(alias: string, dir?: string): Promise<void> {
    const existing = this.tabs.find((t) => t.alias === alias && t.kind === "files");
    if (existing) {
      if (dir) this.setPath(existing.id, dir);
      this.activate(existing.id);
      return;
    }
    if (!(await this.ensureConnected(alias, () => this.openFiles(alias, dir)))) return;
    const start = dir ?? this.hosts.find((h) => h.alias === alias)?.defaultDir ?? "";
    this.push({ id: localId(), kind: "files", alias, title: this.title(alias, "files"), exited: false, path: start });
    this.selected = alias;
  }

  /** Opens path's folder in the file browser with path selected, so it opens in the built-in editor. */
  async openFileAt(alias: string, path: string): Promise<void> {
    const existing = this.tabs.find((t) => t.alias === alias && t.kind === "files");
    if (existing) {
      this.patch(existing.id, { reveal: path });
      this.activate(existing.id);
      return;
    }
    if (!(await this.ensureConnected(alias, () => this.openFileAt(alias, path)))) return;
    const dir = path.slice(0, path.lastIndexOf("/")) || "/";
    this.push({ id: localId(), kind: "files", alias, title: this.title(alias, "files"), exited: false, path: dir, reveal: path });
    this.selected = alias;
  }

  /** The file browser has taken a tab's reveal. */
  revealed(id: string): void {
    this.patch(id, { reveal: undefined });
  }

  /** Opens alias's Docker tab, or goes to the one that is open. */
  async openDocker(alias: string): Promise<void> {
    const existing = this.tabs.find((t) => t.alias === alias && t.kind === "docker");
    if (existing) {
      this.activate(existing.id);
      return;
    }
    if (!(await this.ensureConnected(alias, () => this.openDocker(alias)))) return;
    this.push({ id: localId(), kind: "docker", alias, title: this.title(alias, "docker"), exited: false });
    this.selected = alias;
  }

  /** Runs a command on the server in a tab. once: it changes something there (see Tab.once). */
  async openCommand(alias: string, title: string, command: string, once = false): Promise<void> {
    if (!(await this.ensureConnected(alias, () => this.openCommand(alias, title, command, once)))) return;
    try {
      const id = await SessionService.OpenCommand(alias, command, 120, 32);
      this.push({ id, kind: "editor", alias, title, exited: false, command, once });
    } catch (e) {
      toast.error(`Could not open ${title}`, { description: errMsg(e) });
    }
  }

  /** Opens path in the configured editor, running on the server, in a tab. */
  async openEditor(alias: string, path: string): Promise<void> {
    if (!(await this.ensureConnected(alias, () => this.openEditor(alias, path)))) return;
    try {
      const id = await SessionService.OpenCommand(alias, `${settings.editor} ${shq(path)}`, 120, 32);
      this.push({ id, kind: "editor", alias, title: this.title(alias, "editor", path), exited: false, path });
    } catch (e) {
      toast.error(`Could not open ${path}`, { description: errMsg(e) });
    }
  }

  /** Follows path (e.g. a log) with the follow command, running on the server, in a tab. */
  async openFollow(alias: string, path: string): Promise<void> {
    if (!(await this.ensureConnected(alias, () => this.openFollow(alias, path)))) return;
    const command = followCommandFor(path);
    try {
      const id = await SessionService.OpenCommand(alias, command, 120, 32);
      this.push({ id, kind: "editor", alias, title: `${basename(path)} · follow`, exited: false, path, command });
    } catch (e) {
      toast.error(`Could not follow ${path}`, { description: errMsg(e) });
    }
  }

  /** Shows a tab in its group and focuses that group. */
  activate(id: string | null): void {
    const gid = id ? this.groupOf(id) : this.focusedId;
    if (!gid) return;
    this.groups[gid].activeId = id;
    this.focusGroup(gid);
    const t = this.tabs.find((x) => x.id === id);
    if (!t) return;
    this.selected = t.alias;
    // Already on screen, a restored tab that failed to connect would not try again by itself.
    void this.wake(t.id);
  }

  /** Cycles the focused group's tabs. */
  cycle(delta: number): void {
    const ids = this.groups[this.focusedId]?.tabIds ?? [];
    if (ids.length === 0) return;
    const i = ids.indexOf(this.activeTab ?? "");
    this.activate(ids[(i + delta + ids.length) % ids.length]);
  }

  closeTab(id: string): void {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    if (runs(tab) && !tab.exited && !tab.connecting && !tab.asleep) SessionService.CloseShell(id).catch(() => {});
    this.removeTab(id);
    if (!this.lostTunnels.has(tab.alias) && !this.tabs.some((t) => t.alias === tab.alias)) this.giveUp(tab.alias);
  }

  /** Points a tab, and every group holding it, at a new id. */
  private swapId(from: string, to: string, patch: Partial<Tab> = {}): void {
    this.tabs = this.tabs.map((t) => (t.id === from ? { ...t, ...patch, id: to } : t));
    for (const g of Object.values(this.groups)) {
      g.tabIds = g.tabIds.map((x) => (x === from ? to : x));
      if (g.activeId === from) g.activeId = to;
    }
  }

  /** Takes a tab out of its group and the tab list; its shell is the caller's business. */
  private removeTab(id: string): void {
    const gid = this.groupOf(id);
    if (gid) {
      const g = this.groups[gid];
      const idx = g.tabIds.indexOf(id);
      g.tabIds.splice(idx, 1);
      if (g.activeId === id) g.activeId = nextActive(g.tabIds, idx);
    }
    this.tabs = this.tabs.filter((t) => t.id !== id);
    this.tidy();
  }

  // ---------- groups ----------

  /** The group holding a tab. */
  groupOf(tabId: string): string | undefined {
    return Object.values(this.groups).find((g) => g.tabIds.includes(tabId))?.id;
  }

  /** The tabs of one group, in the group's bar order. */
  groupTabs(groupId: string): Tab[] {
    const ids = this.groups[groupId]?.tabIds ?? [];
    return ids.map((id) => this.tabs.find((t) => t.id === id)).filter((t): t is Tab => !!t);
  }

  /** Makes a group the focused one; its active tab becomes ws.activeTab. */
  focusGroup(groupId: string): void {
    if (!this.groups[groupId] || this.focusedId === groupId) return;
    this.focusedId = groupId;
    const t = this.tabs.find((x) => x.id === this.groups[groupId].activeId);
    if (t) this.selected = t.alias;
  }

  /** Focuses the next or previous group in layout order (Ctrl+Alt+Left/Right). */
  cycleGroup(delta: number): void {
    const ids = leafIds(this.layout);
    if (ids.length < 2) return;
    const i = ids.indexOf(this.focusedId);
    this.focusGroup(ids[(i + delta + ids.length) % ids.length]);
  }

  /** Ctrl+\ and Ctrl+Shift+\: the focused group's active tab moves into a new group beside it. */
  splitFocused(dir: "right" | "bottom"): void {
    const g = this.groups[this.focusedId];
    if (!g?.activeId || g.tabIds.length < 2) return;
    this.dropTab(g.activeId, g.id, dir);
  }

  /** Moves a tab into a group at `index` (a tab bar drop, or the centre of a group). */
  moveTabTo(tabId: string, groupId: string, index: number): void {
    const from = this.groupOf(tabId);
    const to = this.groups[groupId];
    if (!from || !to) return;
    const src = this.groups[from];
    const i = src.tabIds.indexOf(tabId);
    src.tabIds.splice(i, 1);
    // Within one bar the index was counted with the tab still in place.
    if (from === groupId && i < index) index -= 1;
    to.tabIds.splice(Math.max(0, Math.min(index, to.tabIds.length)), 0, tabId);
    if (from !== groupId && src.activeId === tabId) src.activeId = nextActive(src.tabIds, i);
    to.activeId = tabId;
    this.focusGroup(groupId);
    const t = this.tabs.find((x) => x.id === tabId);
    if (t) this.selected = t.alias;
    this.tidy();
  }

  /** A tab dropped on one side of a group splits it; dropped on the centre it joins the group. */
  dropTab(tabId: string, groupId: string, side: Side | "center"): void {
    if (side === "center") {
      this.moveTabTo(tabId, groupId, this.groups[groupId]?.tabIds.length ?? 0);
      return;
    }
    const from = this.groupOf(tabId);
    if (!from || !this.groups[groupId]) return;
    // A group's only tab dropped on its own edge would leave nothing to split.
    if (from === groupId && this.groups[from].tabIds.length === 1) return;
    const src = this.groups[from];
    const i = src.tabIds.indexOf(tabId);
    src.tabIds.splice(i, 1);
    if (src.activeId === tabId) src.activeId = nextActive(src.tabIds, i);
    const nid = layoutId("group");
    this.groups[nid] = { id: nid, tabIds: [tabId], activeId: tabId };
    this.layout = insertBeside(this.layout, groupId, nid, side);
    this.focusedId = nid;
    const t = this.tabs.find((x) => x.id === tabId);
    if (t) this.selected = t.alias;
    this.tidy();
  }

  /**
   * Drops empty groups out of the layout and collapses what that leaves. The last group stays,
   * empty, so the area never vanishes.
   */
  private tidy(): void {
    const alive = (id: string) => (this.groups[id]?.tabIds.length ?? 0) > 0;
    const next: LayoutNode = pruneNode(this.layout, alive) ?? { kind: "group", id: this.focusedId };
    const ids = leafIds(next);
    for (const id of Object.keys(this.groups)) if (!ids.includes(id)) delete this.groups[id];
    this.layout = next;
    if (!ids.includes(this.focusedId)) {
      this.focusedId = ids[0];
      const t = this.tabs.find((x) => x.id === this.groups[ids[0]].activeId);
      if (t) this.selected = t.alias;
    }
  }

  private patch(id: string, patch: Partial<Tab>): void {
    this.tabs = this.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t));
  }

  markExited(id: string): void {
    this.patch(id, { exited: true });
  }

  /** Shell tabs report their directory via OSC 7. */
  setCwd(id: string, cwd: string): void {
    if (hasControlChars(cwd)) return;
    this.patch(id, { cwd });
  }

  /** Files tabs report the directory they show. */
  setPath(id: string, path: string): void {
    this.patch(id, { path });
  }

  // ---------- auth ----------

  /** Answers the head of the auth queue and removes it. */
  async answerAuth(answers: string[], cancel: boolean): Promise<void> {
    const head = this.authQueue[0];
    if (!head) return;
    try {
      await SessionService.AnswerPrompt(head.id, answers, cancel);
    } catch (e) {
      toast.error("Could not answer the prompt", { description: errMsg(e) });
    } finally {
      this.authQueue = this.authQueue.filter((p) => p.id !== head.id);
    }
  }

  // ---------- transfers ----------

  async cancelTransfer(id: string): Promise<void> {
    try {
      await SessionService.CancelTransfer(id);
    } catch (e) {
      toast.error("Could not cancel the transfer", { description: errMsg(e) });
    }
  }
}

/** An id for a tab that has no shell yet. */
export const newTabId = localId;

export const ws = new Workspace();
