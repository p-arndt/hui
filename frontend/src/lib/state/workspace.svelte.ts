// The one store for the workspace: hosts, connections, tabs, tunnels, transfers and the
// overlays (palette, settings, dialogs). Components read fields and call methods; only this
// file talks to the session/host services for workspace-level actions.
import { toast } from "svelte-sonner";
import { onAuthPrompt, onConn, onTransfer, onTunnel } from "$lib/events";
import { settings, tunnelKey, type TabColor, type TunnelMeta } from "$lib/state/settings.svelte";
import {
  ConnStatus,
  Forward,
  HostService,
  OrderUpdate,
  SessionService,
  type AuthPrompt,
  type Host,
  type Transfer,
  type TunnelInfo,
} from "$bindings/hui/services/index";

export type TabKind = "shell" | "editor" | "files";

export interface Tab {
  /** Backend shell id for shell/editor tabs; a local id for files tabs. */
  id: string;
  /** Stays the same when id is swapped (connect, reconnect), so the tab's view is kept. */
  key?: string;
  kind: TabKind;
  alias: string;
  title: string;
  exited: boolean;
  /** Shell tabs: shown before the shell exists, while the host connects; id is still local. */
  connecting?: boolean;
  /** Shell tabs: the working directory reported by the remote shell (OSC 7), if known. */
  cwd?: string;
  /** Editor tabs: the file; files tabs: the directory shown. */
  path?: string;
  /** Editor tabs: the command run on the file, rerun on reconnect; the editor when unset. */
  command?: string;
}

/** An editor group: its tab ids in bar order, and the one its bar shows active. */
export interface Group {
  id: string;
  tabIds: string[];
  activeId: string | null;
}

export type Side = "left" | "right" | "top" | "bottom";

/** Leaves are groups (id = group id); splits divide their area among children, row = side by side. */
export type LayoutNode =
  | { kind: "group"; id: string }
  | { kind: "split"; id: string; dir: "row" | "column"; children: LayoutNode[] };

export interface HostKeyPrompt {
  alias: string;
  hostname: string;
  fingerprint: string;
  keyType: string;
}

export function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** POSIX single-quote a path for a remote shell command line. */
export function shq(s: string): string {
  return `'${s.replaceAll("'", `'\\''`)}'`;
}

/** The command line that follows path on the server, from the follow-command setting. */
export function followCommandFor(path: string): string {
  return `${settings.followCommand} ${shq(path)}`;
}

/** True for C0/DEL/C1 control bytes. Quoting does not help: the TTY/readline acts on them before the shell parses the line. */
export function hasControlChars(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) return true;
  }
  return false;
}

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

function basename(p: string): string {
  const parts = p.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

let localSeq = 0;
const localId = () => `local-${++localSeq}`;

let layoutSeq = 0;
const layoutId = (prefix: string) => `${prefix}-${++layoutSeq}`;
const FIRST_GROUP = layoutId("group");

function leafIds(n: LayoutNode): string[] {
  return n.kind === "group" ? [n.id] : n.children.flatMap(leafIds);
}

/** Drops groups that fail `keep`, collapses splits left with one child and flattens same-direction nesting. */
function pruneNode(n: LayoutNode, keep: (id: string) => boolean): LayoutNode | null {
  if (n.kind === "group") return keep(n.id) ? n : null;
  const kids = n.children.map((c) => pruneNode(c, keep)).filter((c): c is LayoutNode => c !== null);
  const flat = kids.flatMap((c) => (c.kind === "split" && c.dir === n.dir ? c.children : [c]));
  if (flat.length === 0) return null;
  if (flat.length === 1) return flat[0];
  return { ...n, children: flat };
}

/** Puts `added` next to the leaf `target` on `side`, in a new split or among siblings of the same direction. */
function insertBeside(n: LayoutNode, target: string, added: string, side: Side): LayoutNode {
  const dir = side === "left" || side === "right" ? "row" : "column";
  const before = side === "left" || side === "top";
  if (n.kind === "group") {
    if (n.id !== target) return n;
    const leaf: LayoutNode = { kind: "group", id: added };
    return { kind: "split", id: layoutId("split"), dir, children: before ? [leaf, n] : [n, leaf] };
  }
  const at = n.children.findIndex((c) => c.kind === "group" && c.id === target);
  if (n.dir === dir && at >= 0) {
    const children = [...n.children];
    children.splice(before ? at : at + 1, 0, { kind: "group", id: added });
    return { ...n, children };
  }
  return { ...n, children: n.children.map((c) => insertBeside(c, target, added, side)) };
}

/** The tab that takes over the bar when the one at `index` leaves: its neighbour. */
function nextActive(ids: string[], index: number): string | null {
  return ids[Math.min(index, ids.length - 1)] ?? null;
}

class Workspace {
  hosts = $state<Host[]>([]);
  /** Folder names in manual order, empty folders included (hop's config). */
  folders = $state<string[]>([]);
  /** Each folder's jump host, by folder name; a folder without one is absent (hop's config). */
  folderJumps = $state<Record<string, string>>({});
  hostsLoaded = $state(false);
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

  tunnels = $state<Record<string, TunnelInfo[]>>({});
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
  /** Whether the tunnels popover (status bar) is open. */
  tunnelsOpen = $state(false);
  /** Host the tunnels popover puts first, shown even without tunnels; null = none in particular. */
  tunnelsFor = $state<string | null>(null);
  /** Hosts whose connection was lost and not yet re-established or closed (see onConn). */
  private lostConns = new Set<string>();
  /** Bumped whenever a host's tunnel list changes, so an older bulk load does not overwrite it. */
  private tunnelsVersion = new Map<string, number>();
  /** Host row the tunnels popover opens next to; null = at its status bar entry. */
  tunnelsAnchor = $state<HTMLElement | null>(null);
  sidebarOpen = $state(true);

  /** Run after a host key was trusted: the action that was interrupted by it. */
  private afterTrust: (() => Promise<void>) | null = null;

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
        this.statuses = { ...this.statuses, [e.alias]: e.status };
        if (e.status === ConnStatus.StatusLost) {
          this.tabs = this.tabs.map((t) =>
            t.alias === e.alias && t.kind !== "files" && !t.connecting ? { ...t, exited: true } : t,
          );
          toast.error(`Connection to ${e.alias} lost`, {
            description: e.error || undefined,
            action: { label: "Reconnect", onClick: () => void this.reconnect(e.alias) },
            duration: 10000,
          });
        }
        if (e.status !== ConnStatus.StatusConnected) {
          const { [e.alias]: _, ...rest } = this.latency;
          this.latency = rest;
        }
        // A lost connection comes back through Reconnect, which restores what was running
        // (including tunnels stopped by hand staying stopped); start-on-connect is for a fresh connect.
        if (e.status === ConnStatus.StatusLost) this.lostConns.add(e.alias);
        else if (e.status === ConnStatus.StatusIdle) this.lostConns.delete(e.alias);
        if (e.status === ConnStatus.StatusConnected) {
          if (this.lostConns.delete(e.alias)) void this.loadTunnels(e.alias);
          else void this.autoStartTunnels(e.alias);
        } else void this.loadTunnels(e.alias);
      }),
      onAuthPrompt((p) => (this.authQueue = [...this.authQueue, p])),
      onTunnel((t) => {
        this.touchTunnels(t.alias);
        const list = this.tunnels[t.alias] ?? [];
        const i = list.findIndex((x) => x.forward.id === t.forward.id);
        const next = i < 0 ? [...list, t] : list.map((x, j) => (j === i ? t : x));
        this.tunnels = { ...this.tunnels, [t.alias]: next };
        if (t.error) toast.error(`Tunnel on ${t.alias} failed`, { description: t.error });
      }),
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

    return () => {
      offs.forEach((off) => off());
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
      void this.loadAllTunnels(this.hosts.map((h) => h.alias).filter((a) => !(a in this.tunnels)));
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
      if (this.selected === originalAlias) this.selected = h.alias;
      // The per-host "open with" lives in hui's settings, keyed by alias: it follows the rename.
      const own = settings.hostOpenWith[originalAlias];
      if (own) settings.setHostOpenWith(h.alias, own, originalAlias);
      settings.moveTunnelMeta(originalAlias, h.alias);
      const color = settings.hostColor[originalAlias];
      if (color) settings.setColor("hostColor", h.alias, color, originalAlias);
      const { [originalAlias]: _, ...rest } = this.tunnels;
      this.tunnels = rest;
      if (this.tunnelsFor === originalAlias) this.tunnelsFor = h.alias;
    }
    await this.reloadHosts();
    void this.loadTunnels(h.alias);
  }

  async deleteHost(alias: string): Promise<void> {
    try {
      await HostService.Delete(alias);
      settings.setHostOpenWith(alias, undefined);
      settings.moveTunnelMeta(alias, undefined);
      settings.setColor("hostColor", alias, undefined);
      const { [alias]: _, ...rest } = this.tunnels;
      this.tunnels = rest;
      if (this.tunnelsFor === alias) this.tunnelsFor = null;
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

  // ---------- connections ----------

  /**
   * Connects alias if needed. Returns false if the connection did not come up — including when a
   * host key must be trusted first; then `then` runs after the user trusts it.
   */
  async ensureConnected(alias: string, then: () => Promise<void>): Promise<boolean> {
    if (this.statuses[alias] === ConnStatus.StatusConnected) return true;
    try {
      const r = await SessionService.Connect(alias);
      if (r.kind === "hostkey") {
        this.hostKey = { alias, hostname: r.hostname, fingerprint: r.fingerprint, keyType: r.keyType };
        this.afterTrust = then;
        return false;
      }
      return true;
    } catch (e) {
      toast.error(`Could not connect to ${alias}`, { description: errMsg(e) });
      return false;
    }
  }

  /** Called by the host key dialog's accept button. */
  async trustHostKey(): Promise<void> {
    const hk = this.hostKey;
    if (!hk) return;
    this.hostKey = null;
    const then = this.afterTrust;
    this.afterTrust = null;
    try {
      const r = await SessionService.ConnectTrusting(hk.alias, hk.fingerprint);
      if (r.kind !== "ok") {
        toast.error(`Host key for ${hk.alias} was not accepted`);
        return;
      }
    } catch (e) {
      toast.error("Could not trust host key", { description: errMsg(e) });
      return;
    }
    await then?.();
  }

  dismissHostKey(): void {
    this.hostKey = null;
    this.afterTrust = null;
  }

  async disconnect(alias: string): Promise<void> {
    try {
      await SessionService.Disconnect(alias);
      this.tabs = this.tabs.map((t) =>
        t.alias === alias && t.kind !== "files" && !t.connecting ? { ...t, exited: true } : t,
      );
    } catch (e) {
      toast.error(`Could not disconnect from ${alias}`, { description: errMsg(e) });
    }
  }

  /** Re-dials a lost host and reopens its exited shell tabs in place. */
  async reconnect(alias: string): Promise<void> {
    try {
      const r = await SessionService.Reconnect(alias);
      if (r.kind === "hostkey") {
        this.hostKey = { alias, hostname: r.hostname, fingerprint: r.fingerprint, keyType: r.keyType };
        this.afterTrust = () => this.reopenTabs(alias);
        return;
      }
      await this.reopenTabs(alias);
      toast.success(`Reconnected to ${alias}`);
    } catch (e) {
      toast.error(`Could not reconnect to ${alias}`, { description: errMsg(e) });
    }
  }

  private async reopenTabs(alias: string): Promise<void> {
    // Only the first shell gets the startup command: N tabs attaching one tmux session would mirror it.
    let startupTyped = false;
    for (const tab of this.tabs.filter((t) => t.alias === alias && t.exited && t.kind !== "files" && !t.connecting)) {
      try {
        const id =
          tab.kind === "editor" && tab.path
            ? await SessionService.OpenCommand(alias, tab.command ?? `${settings.editor} ${shq(tab.path)}`, 120, 32)
            : await SessionService.OpenShell(alias, 120, 32);
        if (tab.kind === "shell" && tab.cwd && !hasControlChars(tab.cwd))
          await SessionService.Write(id, `cd -- ${shq(tab.cwd)}\r`);
        if (tab.kind === "shell" && !startupTyped) {
          startupTyped = true;
          await this.typeStartupCommand(alias, id);
        }
        this.swapId(tab.id, id, { exited: false });
      } catch (e) {
        toast.error(`Could not reopen a tab on ${alias}`, { description: errMsg(e) });
      }
    }
  }

  // ---------- tabs ----------

  private title(alias: string, kind: TabKind, path?: string): string {
    if (kind === "editor" && path) return basename(path);
    if (kind === "files") return `${alias} · files`;
    const n = this.tabs.filter((t) => t.alias === alias && t.kind === "shell").length;
    return n === 0 ? alias : `${alias} (${n + 1})`;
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
    if (t) this.selected = t.alias;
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
    if (tab.kind !== "files" && !tab.exited && !tab.connecting) SessionService.CloseShell(id).catch(() => {});
    this.removeTab(id);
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

  markExited(id: string): void {
    this.tabs = this.tabs.map((t) => (t.id === id ? { ...t, exited: true } : t));
  }

  /** Shell tabs report their directory via OSC 7. */
  setCwd(id: string, cwd: string): void {
    if (hasControlChars(cwd)) return;
    this.tabs = this.tabs.map((t) => (t.id === id ? { ...t, cwd } : t));
  }

  /** Files tabs report the directory they show. */
  setPath(id: string, path: string): void {
    this.tabs = this.tabs.map((t) => (t.id === id ? { ...t, path } : t));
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

  // ---------- tunnels ----------

  async loadTunnels(alias: string): Promise<void> {
    try {
      const list = (await SessionService.Tunnels(alias)) ?? [];
      this.touchTunnels(alias);
      this.tunnels = { ...this.tunnels, [alias]: list };
    } catch (e) {
      toast.error(`Could not load tunnels for ${alias}`, { description: errMsg(e) });
    }
  }

  async startTunnel(alias: string, id: number): Promise<void> {
    if (!(await this.ensureConnected(alias, () => this.startTunnel(alias, id)))) return;
    try {
      await SessionService.StartTunnel(alias, id);
    } catch (e) {
      toast.error(`Could not start tunnel on ${alias}`, { description: errMsg(e) });
    }
    await this.loadTunnels(alias);
  }

  async stopTunnel(alias: string, id: number): Promise<void> {
    try {
      await SessionService.StopTunnel(alias, id);
    } catch (e) {
      toast.error(`Could not stop tunnel on ${alias}`, { description: errMsg(e) });
    }
    await this.loadTunnels(alias);
  }

  /**
   * Loads the saved tunnels of the given hosts, so the popover and the host markers know them.
   * Each host is merged as it arrives; one that changed meanwhile (an event, a single load) keeps
   * its newer list. Hosts that no longer exist are dropped.
   */
  async loadAllTunnels(aliases: string[]): Promise<void> {
    const live = new Set(this.hosts.map((h) => h.alias));
    const gone = Object.keys(this.tunnels).filter((a) => !live.has(a));
    if (gone.length) {
      const next = { ...this.tunnels };
      for (const a of gone) delete next[a];
      this.tunnels = next;
    }
    await Promise.all(
      aliases.map(async (alias) => {
        const v = this.tunnelsVersion.get(alias) ?? 0;
        const list = await SessionService.Tunnels(alias).catch(() => null);
        if (!list || (this.tunnelsVersion.get(alias) ?? 0) !== v || !live.has(alias)) return;
        this.tunnels = { ...this.tunnels, [alias]: list };
      }),
    );
  }

  private touchTunnels(alias: string): void {
    this.tunnelsVersion.set(alias, (this.tunnelsVersion.get(alias) ?? 0) + 1);
  }

  /**
   * Starts alias's forwards that are set to start on connect. Runs on every "connected", so a
   * reconnect brings them up too; one already running is left alone. A failure shows on the
   * tunnel (tunnel:status) and never fails the connection.
   */
  async autoStartTunnels(alias: string): Promise<void> {
    await this.loadTunnels(alias);
    const due = (this.tunnels[alias] ?? []).filter(
      (t) => !t.running && settings.tunnelMetaFor(alias, tunnelKey(t.forward)).autoStart,
    );
    if (!due.length) return;
    await Promise.all(due.map((t) => SessionService.StartTunnel(alias, t.forward.id).catch(() => undefined)));
    await this.loadTunnels(alias);
  }

  /** Host to offer a first tunnel for while none exists anywhere: the one in front or selected, or the only one. */
  defaultTunnelHost(): string | null {
    if (Object.values(this.tunnels).some((list) => list.length > 0)) return null;
    return this.currentAlias ?? (this.hosts.length === 1 ? this.hosts[0].alias : null);
  }

  /**
   * Opens the tunnels popover. With an alias that host comes first, ready for a first tunnel when
   * it has none, and the popover opens next to its row in the sidebar when that is in view; without one, the host in front (or the selected one) does while no tunnel exists yet.
   */
  showTunnels(alias: string | null = null): void {
    this.tunnelsFor = alias ?? this.defaultTunnelHost();
    this.tunnelsAnchor = alias ? visibleHostRow(alias) : null;
    this.tunnelsOpen = true;
    if (alias) void this.loadTunnels(alias);
  }

  /**
   * Adds (f.id 0) or updates a forward on alias with its hui extras. A running forward whose
   * definition changed is restarted with the new one. Errors propagate for inline display.
   */
  async saveForward(alias: string, f: Forward, meta: TunnelMeta): Promise<Forward> {
    const before = f.id ? (this.tunnels[alias] ?? []).find((t) => t.forward.id === f.id) : undefined;
    let saved: Forward;
    if (before) {
      await HostService.UpdateForward(alias, f);
      saved = (await HostService.ListForwards(alias))?.find((x) => x.id === f.id) ?? f;
    } else {
      saved = await HostService.AddForward(alias, f);
    }
    settings.setTunnelMeta(alias, tunnelKey(saved), meta, before ? tunnelKey(before.forward) : tunnelKey(saved));
    const old = before?.forward;
    const changed =
      !!old &&
      (old.kind !== saved.kind ||
        old.bindHost !== saved.bindHost ||
        old.bindPort !== saved.bindPort ||
        old.targetHost !== saved.targetHost ||
        old.targetPort !== saved.targetPort);
    if (before?.running && changed) {
      await this.stopTunnel(alias, saved.id);
      await this.startTunnel(alias, saved.id);
    } else {
      await this.loadTunnels(alias);
    }
    return saved;
  }

  /** Stops (if running) and deletes a forward, dropping its hui extras. Errors propagate. */
  async deleteForward(alias: string, id: number): Promise<void> {
    const t = (this.tunnels[alias] ?? []).find((x) => x.forward.id === id);
    // A running tunnel would keep listening after its forward is gone, with no way to stop it.
    if (t?.running) await this.stopTunnel(alias, id);
    await HostService.DeleteForward(alias, id);
    if (t) settings.setTunnelMeta(alias, tunnelKey(t.forward), {});
    await this.loadTunnels(alias);
  }

  /** A forward's name, else its ports ("5433 → 5432"). */
  tunnelLabel(alias: string, f: Forward): string {
    return settings.tunnelMetaFor(alias, tunnelKey(f)).name || `${f.bindPort} → ${f.targetPort}`;
  }

  /** Number of running tunnels per host, for badges. */
  runningTunnels(alias: string): number {
    return (this.tunnels[alias] ?? []).filter((t) => t.running).length;
  }

  /** alias's forwards whose last start failed (or that stopped on their own with an error). */
  failedTunnels(alias: string): TunnelInfo[] {
    return (this.tunnels[alias] ?? []).filter((t) => !t.running && !!t.error);
  }
}

/** alias's row in the sidebar, when it is rendered and scrolled into view. */
function visibleHostRow(alias: string): HTMLElement | null {
  const list = document.querySelector<HTMLElement>("[data-host-list]");
  const row = list?.querySelector<HTMLElement>(`[data-alias="${CSS.escape(alias)}"]`);
  if (!list || !row) return null;
  const l = list.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  return r.height > 0 && r.top >= l.top && r.bottom <= l.bottom ? row : null;
}

export const ws = new Workspace();
