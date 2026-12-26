// One host's Docker tab: its containers and what they use, read again and again while the tab is
// looked at, and the actions on them.
import { Browser } from "@wailsio/runtime";
import { toast } from "svelte-sonner";
import {
  SessionService,
  type DockerContainer,
  type DockerPort,
  type DockerUsage,
  type DockerView,
  type Forward,
} from "$bindings/hui/services/index";
import { localPorts, portUrl, targetHost, type DockerGroup } from "$lib/docker";
import { tunnels } from "$lib/state/tunnels.svelte";
import { ws } from "$lib/state/workspace.svelte";
import { errMsg } from "$lib/utils";

/** What a container can be told to do. */
export type DockerVerb = "start" | "stop" | "restart";
/** What can be done to a whole project; all of them run in a tab. */
export type ComposeKind = "logs" | "restart" | "update" | "up" | "stop";

export const POLL = 5_000;
/** The host is not connected yet: look again this soon. */
const SOON = 1_000;
/** This many failed reads in a row, and the error is shown over the last list. */
const MISSES = 3;
/** Local ports a new tunnel is tried on before giving up. */
const TRIES = 10;
/** How macOS and Linux, Windows, and a Windows port reservation say that a local port is not free. */
const PORT_TAKEN = /address already in use|only one usage of each socket address|forbidden by its access permissions/i;

export class DockerHost {
  /** The last list; null until the first one is there. */
  view = $state<DockerView | null>(null);
  /** By container id; empty until docker has measured. */
  usage = $state<Record<string, DockerUsage>>({});
  /** Why the list could not be read (the connection, not Docker itself). */
  error = $state<string | null>(null);
  /** A list is being read because the user asked. */
  refreshing = $state(false);
  /** Container ids with an action under way. */
  busy = $state<Record<string, DockerVerb>>({});

  private misses = 0;
  /** The login may not use Docker. Asking again would leave a refused sudo in the server's log each time. */
  private denied = false;
  /** Reads run one after another, so an answer never overtakes the one asked before it. */
  private gate: Promise<unknown> = Promise.resolve();

  constructor(readonly alias: string) {}

  /**
   * Reads the list and the usage until the returned function is called. A host that refuses is asked
   * once, and again on refresh() or a new connection.
   */
  watch(): () => void {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const round = async () => {
      const pause = await this.serial(async () => {
        if (stopped) return null;
        if (ws.statuses[this.alias] !== "connected") {
          this.denied = false;
          return SOON;
        }
        if (this.denied) return SOON;
        await this.readAll(() => !stopped);
        return POLL;
      });
      if (pause !== null && !stopped) timer = setTimeout(() => void round(), pause);
    };
    void round();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }

  async refresh(): Promise<void> {
    this.refreshing = true;
    try {
      await this.serial(() => this.readAll(() => true));
    } finally {
      this.refreshing = false;
    }
  }

  /** Runs verb on a container, then reads the list again. A failure is toasted. */
  async act(c: DockerContainer, verb: DockerVerb): Promise<void> {
    if (this.busy[c.id]) return;
    this.busy = { ...this.busy, [c.id]: verb };
    try {
      await SessionService.DockerAction(this.alias, c.id, verb);
    } catch (e) {
      toast.error(`Could not ${verb} ${c.name}`, { description: errMsg(e) });
    } finally {
      await this.refresh();
      const { [c.id]: _, ...rest } = this.busy;
      this.busy = rest;
    }
  }

  /** Follows a container's logs in a tab. */
  async openLogs(c: DockerContainer): Promise<void> {
    const title = `${c.name} · logs`;
    const command = await this.ask(title, () => SessionService.DockerCommand(this.alias, "logs", c.name));
    if (command !== null) await ws.openCommand(this.alias, title, command);
  }

  /** Opens a shell in a running container in a tab. */
  async openShell(c: DockerContainer): Promise<void> {
    const title = `${c.name} · shell`;
    const command = await this.ask(title, () => SessionService.DockerCommand(this.alias, "shell", c.name));
    if (command !== null) await ws.openCommand(this.alias, title, command);
  }

  /** Runs something on a whole project in a tab, so its output can be read. */
  async compose(g: DockerGroup, kind: ComposeKind): Promise<void> {
    const title = `${g.name} · ${kind}`;
    const project = { name: g.name, workingDir: g.dir, configFiles: g.configFiles, envFiles: g.envFiles };
    const command = await this.ask(title, () => SessionService.DockerComposeCommand(this.alias, kind, project));
    // Only logs is safe to run again; the rest changes the project and must not repeat by itself.
    if (command !== null) await ws.openCommand(this.alias, title, command, kind !== "logs");
  }

  /** Opens a project's compose file in the files tab. */
  async editCompose(g: DockerGroup): Promise<void> {
    const file = g.configFiles[0];
    if (!file) {
      toast.error(`No compose file known for ${g.name}`);
      return;
    }
    try {
      await ws.openFileAt(this.alias, file);
    } catch (e) {
      toast.error(`Could not open ${file}`, { description: errMsg(e) });
    }
  }

  /** Opens a published port in the browser, through a tunnel that is made if there is none. */
  async openPort(c: DockerContainer, p: DockerPort): Promise<void> {
    if (!(await ws.ensureConnected(this.alias, () => this.openPort(c, p)))) return;
    let bindPort: number | null;
    try {
      bindPort = await this.tunnelPort(c, p);
    } catch (e) {
      toast.error(`Could not tunnel to ${c.name}`, { description: errMsg(e) });
      return;
    }
    if (bindPort === null) {
      toast.error(`Could not tunnel to ${c.name} on port ${p.hostPort}`);
      return;
    }
    try {
      await Browser.OpenURL(portUrl(p, bindPort));
    } catch (e) {
      toast.error("Could not open the browser", { description: errMsg(e) });
    }
  }

  /** Runs reads through the gate: the one after the other, whoever asks. */
  private serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.gate.then(task);
    this.gate = run.catch(() => {});
    return run;
  }

  /** One list read, then the usage while something runs. live() says whether the answer still counts. */
  private async readAll(live: () => boolean): Promise<void> {
    let view: DockerView;
    try {
      view = await SessionService.Docker(this.alias);
    } catch (e) {
      if (!live()) return;
      this.misses++;
      if (!this.view || this.misses >= MISSES) this.error = errMsg(e);
      return;
    }
    if (!live()) return;
    this.misses = 0;
    this.error = null;
    this.view = view;
    this.denied = view.state === "denied";
    const ids = new Set(view.containers.map((c) => c.id));
    this.usage = Object.fromEntries(Object.entries(this.usage).filter(([id]) => ids.has(id)));

    if (view.state !== "ok" || !view.containers.some((c) => c.state === "running")) return;
    try {
      const list = await SessionService.DockerStats(this.alias);
      if (!live()) return;
      this.usage = Object.fromEntries(list.filter((u) => ids.has(u.id)).map((u) => [u.id, u]));
    } catch {
      // Keeps the last usage: a measurement that failed is no reason to blank the numbers.
    }
  }

  /** Runs a command builder; a failure is toasted and gives null. */
  private async ask(title: string, command: () => Promise<string>): Promise<string | null> {
    try {
      return await command();
    } catch (e) {
      toast.error(`Could not open ${title}`, { description: errMsg(e) });
      return null;
    }
  }

  /** The local port of a tunnel to a published port: a running one, else a stopped one started, else a new one. */
  private async tunnelPort(c: DockerContainer, p: DockerPort): Promise<number | null> {
    const target = targetHost(p);
    await tunnels.loadAll(ws.hosts.map((h) => h.alias));
    const mine = (tunnels.byHost[this.alias] ?? []).filter(
      (t) => t.forward.kind === "local" && t.forward.targetHost === target && t.forward.targetPort === p.hostPort,
    );
    const running = mine.find((t) => t.running);
    if (running) return running.forward.bindPort;
    const stopped = mine[0];
    if (stopped) return (await this.startTunnel(stopped.forward.id)) ? stopped.forward.bindPort : null;
    return this.newTunnel(c, p, target);
  }

  /** Saves a forward to the published port on the first free local port that starts. */
  private async newTunnel(c: DockerContainer, p: DockerPort, target: string): Promise<number | null> {
    const taken = new Set(Object.values(tunnels.byHost).flat().map((t) => t.forward.bindPort));
    const candidates = localPorts(p.hostPort).filter((port) => !taken.has(port)).slice(0, TRIES);
    for (const bindPort of candidates) {
      const saved = await tunnels.saveForward(
        this.alias,
        { id: 0, kind: "local", bindHost: "127.0.0.1", bindPort, targetHost: target, targetPort: p.hostPort } as Forward,
        { name: c.name },
      );
      let started = false;
      try {
        started = await this.startTunnel(saved.id);
      } finally {
        if (!started) await tunnels.deleteForward(this.alias, saved.id);
      }
      if (started) return bindPort;
    }
    return null;
  }

  /** Starts a forward and reloads the list. False when its local port is taken; rejects on anything else. */
  private async startTunnel(id: number): Promise<boolean> {
    const done = tunnels.tryOut(this.alias, id);
    try {
      await SessionService.StartTunnel(this.alias, id);
      return true;
    } catch (e) {
      if (PORT_TAKEN.test(errMsg(e))) return false;
      throw e;
    } finally {
      done();
      await tunnels.load(this.alias);
    }
  }
}
