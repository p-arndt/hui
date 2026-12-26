// The tunnels (saved port forwards) of every host, their live state and the tunnels popover.
// Its own store: components import `tunnels` directly. What it needs of the workspace comes in
// through attach() (the workspace calls it), so this module never imports the workspace.
import { toast } from "svelte-sonner";
import { settings, tunnelKey, type TunnelMeta } from "$lib/state/settings.svelte";
import { Forward, HostService, SessionService, type Host, type TunnelInfo } from "$bindings/hui/services/index";
import { errMsg } from "$lib/utils";

/** What the tunnels need from the workspace. */
export interface TunnelHost {
  readonly hosts: Host[];
  /** The host in front (active tab) or selected. */
  readonly currentAlias: string | null;
  /** Connects alias if needed; false when it did not come up (then runs later, after a trust). */
  ensureConnected(alias: string, then: () => Promise<void>): Promise<boolean>;
}

export class Tunnels {
  /** Each host's saved tunnels with their state, by alias. */
  byHost = $state<Record<string, TunnelInfo[]>>({});
  /** Whether the tunnels popover (status bar) is open. */
  open = $state(false);
  /** Host the popover puts first, shown even without tunnels; null = none in particular. */
  forAlias = $state<string | null>(null);
  /** Host row the popover opens next to; null = at its status bar entry. */
  anchor = $state<HTMLElement | null>(null);

  /** Bumped whenever a host's list changes, so an older bulk load does not overwrite it. */
  private version = new Map<string, number>();

  /** Tunnels being tried out: whoever does that tells the user how it went. */
  private trying = new Set<string>();

  private ws: TunnelHost | null = null;

  /** Connects the store to the workspace it serves; called once by the workspace. */
  attach(host: TunnelHost): void {
    this.ws = host;
  }

  private get host(): TunnelHost {
    if (!this.ws) throw new Error("tunnels: not attached to a workspace");
    return this.ws;
  }

  async load(alias: string): Promise<void> {
    try {
      const list = (await SessionService.Tunnels(alias)) ?? [];
      this.touch(alias);
      this.byHost = { ...this.byHost, [alias]: list };
    } catch (e) {
      toast.error(`Could not load tunnels for ${alias}`, { description: errMsg(e) });
    }
  }

  async start(alias: string, id: number): Promise<void> {
    if (!(await this.host.ensureConnected(alias, () => this.start(alias, id)))) return;
    try {
      await SessionService.StartTunnel(alias, id);
    } catch (e) {
      toast.error(`Could not start tunnel on ${alias}`, { description: errMsg(e) });
    }
    await this.load(alias);
  }

  async stop(alias: string, id: number): Promise<void> {
    try {
      await SessionService.StopTunnel(alias, id);
    } catch (e) {
      toast.error(`Could not stop tunnel on ${alias}`, { description: errMsg(e) });
    }
    await this.load(alias);
  }

  /** Keeps a failure of alias's forward id quiet until the returned function is called. */
  tryOut(alias: string, id: number): () => void {
    const key = `${alias}:${id}`;
    this.trying.add(key);
    // The event with the failure can arrive after the call that caused it has returned.
    return () => setTimeout(() => this.trying.delete(key), 1000);
  }

  /** A tunnel:status event: puts the new state in place and toasts a failure. */
  update(t: TunnelInfo): void {
    this.touch(t.alias);
    const list = this.byHost[t.alias] ?? [];
    const i = list.findIndex((x) => x.forward.id === t.forward.id);
    const next = i < 0 ? [...list, t] : list.map((x, j) => (j === i ? t : x));
    this.byHost = { ...this.byHost, [t.alias]: next };
    if (t.error && !this.trying.has(`${t.alias}:${t.forward.id}`)) toast.error(`Tunnel on ${t.alias} failed`, { description: t.error });
  }

  /**
   * Loads the saved tunnels of the given hosts, so the popover and the host markers know them.
   * Each host is merged as it arrives; one that changed meanwhile (an event, a single load) keeps
   * its newer list. Hosts that no longer exist are dropped.
   */
  async loadAll(aliases: string[]): Promise<void> {
    const live = new Set(this.host.hosts.map((h) => h.alias));
    const gone = Object.keys(this.byHost).filter((a) => !live.has(a));
    if (gone.length) {
      const next = { ...this.byHost };
      for (const a of gone) delete next[a];
      this.byHost = next;
    }
    await Promise.all(
      aliases.map(async (alias) => {
        const v = this.version.get(alias) ?? 0;
        const list = await SessionService.Tunnels(alias).catch(() => null);
        if (!list || (this.version.get(alias) ?? 0) !== v || !live.has(alias)) return;
        this.byHost = { ...this.byHost, [alias]: list };
      }),
    );
  }

  private touch(alias: string): void {
    this.version.set(alias, (this.version.get(alias) ?? 0) + 1);
  }

  /**
   * Starts alias's forwards that are set to start on connect. Runs on every "connected", so a
   * reconnect brings them up too; one already running is left alone. A failure shows on the
   * tunnel (tunnel:status) and never fails the connection.
   */
  async autoStart(alias: string): Promise<void> {
    await this.load(alias);
    const due = (this.byHost[alias] ?? []).filter(
      (t) => !t.running && settings.tunnelMetaFor(alias, tunnelKey(t.forward)).autoStart,
    );
    if (!due.length) return;
    await Promise.all(due.map((t) => SessionService.StartTunnel(alias, t.forward.id).catch(() => undefined)));
    await this.load(alias);
  }

  /** A host was renamed: its list and the popover's focus follow (the hui extras move in settings). */
  renamed(from: string, to: string): void {
    const { [from]: _, ...rest } = this.byHost;
    this.byHost = rest;
    if (this.forAlias === from) this.forAlias = to;
  }

  /** A host was deleted: its list goes, and the popover no longer puts it first. */
  dropped(alias: string): void {
    const { [alias]: _, ...rest } = this.byHost;
    this.byHost = rest;
    if (this.forAlias === alias) this.forAlias = null;
  }

  /** Host to offer a first tunnel for while none exists anywhere: the one in front or selected, or the only one. */
  defaultHost(): string | null {
    if (Object.values(this.byHost).some((list) => list.length > 0)) return null;
    const hosts = this.host.hosts;
    return this.host.currentAlias ?? (hosts.length === 1 ? hosts[0].alias : null);
  }

  /**
   * Opens the tunnels popover. With an alias that host comes first, ready for a first tunnel when
   * it has none, and the popover opens next to its row in the sidebar when that is in view;
   * without one, the host in front (or the selected one) does while no tunnel exists yet.
   */
  show(alias: string | null = null): void {
    this.forAlias = alias ?? this.defaultHost();
    this.anchor = alias ? visibleHostRow(alias) : null;
    this.open = true;
    if (alias) void this.load(alias);
  }

  /**
   * Adds (f.id 0) or updates a forward on alias with its hui extras. A running forward whose
   * definition changed is restarted with the new one. Errors propagate for inline display.
   */
  async saveForward(alias: string, f: Forward, meta: TunnelMeta): Promise<Forward> {
    const before = f.id ? (this.byHost[alias] ?? []).find((t) => t.forward.id === f.id) : undefined;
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
      await this.stop(alias, saved.id);
      await this.start(alias, saved.id);
    } else {
      await this.load(alias);
    }
    return saved;
  }

  /** Stops (if running) and deletes a forward, dropping its hui extras. Errors propagate. */
  async deleteForward(alias: string, id: number): Promise<void> {
    const t = (this.byHost[alias] ?? []).find((x) => x.forward.id === id);
    // A running tunnel would keep listening after its forward is gone, with no way to stop it.
    if (t?.running) await this.stop(alias, id);
    await HostService.DeleteForward(alias, id);
    if (t) settings.setTunnelMeta(alias, tunnelKey(t.forward), {});
    await this.load(alias);
  }

  /** A forward's name, else its ports ("5433 → 5432"). */
  label(alias: string, f: Forward): string {
    return settings.tunnelMetaFor(alias, tunnelKey(f)).name || `${f.bindPort} → ${f.targetPort}`;
  }

  /** Number of running tunnels per host, for badges. */
  running(alias: string): number {
    return (this.byHost[alias] ?? []).filter((t) => t.running).length;
  }

  /** alias's forwards whose last start failed (or that stopped on their own with an error). */
  failed(alias: string): TunnelInfo[] {
    return (this.byHost[alias] ?? []).filter((t) => !t.running && !!t.error);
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

export const tunnels = new Tunnels();
