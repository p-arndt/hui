// What the Docker tab makes of a host's containers. Pure: no DOM, no backend.
import type { DockerContainer, DockerPort } from "$bindings/hui/services/index";

/** The containers of one Compose project, or all that belong to none (name ""). */
export interface DockerGroup {
  name: string;
  /** The folder of its compose file, "" when unknown. */
  dir: string;
  configFiles: string[];
  envFiles: string[];
  containers: DockerContainer[];
  /** How many run and how many there are, also of those the filter hides. */
  running: number;
  total: number;
  /** Something of it is up (see isUp), so there is something to stop. */
  up: boolean;
}

/** Projects by name, then the containers without one; containers by service or name. query filters. */
export function groupContainers(list: DockerContainer[], query: string): DockerGroup[] {
  const q = query.trim().toLowerCase();
  const projectMatches = new Set(
    list.map((c) => c.project).filter((p) => p !== "" && q !== "" && p.toLowerCase().includes(q)),
  );
  const byProject = new Map<string, DockerContainer[]>();
  for (const c of list) {
    const shown =
      q === "" ||
      projectMatches.has(c.project) ||
      [c.name, c.image, c.service, c.project].some((f) => f.toLowerCase().includes(q));
    if (!shown) continue;
    byProject.set(c.project, [...(byProject.get(c.project) ?? []), c]);
  }

  const names = [...byProject.keys()].filter((n) => n !== "").sort((a, b) => a.localeCompare(b));
  if (byProject.has("")) names.push("");
  return names.map((name) => {
    const containers = (byProject.get(name) ?? []).sort((a, b) =>
      (a.service || a.name).localeCompare(b.service || b.name) || a.name.localeCompare(b.name),
    );
    const withWorkingDir = containers.find((c) => c.workingDir !== "");
    const withFiles = containers.find((c) => c.configFiles?.length);
    const configFiles = withFiles?.configFiles ?? [];
    return {
      name,
      dir: withWorkingDir?.workingDir || folderOf(configFiles[0] ?? ""),
      configFiles,
      envFiles: withFiles?.envFiles ?? [],
      containers,
      running: list.filter((c) => c.project === name && c.state === "running").length,
      total: list.filter((c) => c.project === name).length,
      up: list.some((c) => c.project === name && isUp(c)),
    };
  });
}

/** The folder of a path: "/" for a file at the root, "" when there is no folder. */
function folderOf(file: string): string {
  const i = file.lastIndexOf("/");
  if (i < 0) return "";
  return i === 0 ? "/" : file.slice(0, i);
}

/** "40 s", "5 min", "3 h", "3 d"; a negative span (clock skew) reads as none. */
function span(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
}

/**
 * Whether there is something to stop. One that keeps crashing is mostly caught between two starts, and
 * docker does not start a paused one.
 */
export function isUp(c: DockerContainer): boolean {
  return c.state === "running" || c.state === "restarting" || c.state === "paused";
}

/** What a program leaves behind that was told to stop (SIGINT, SIGKILL, SIGTERM), not one that failed. */
const STOPPED = new Set([130, 137, 143]);

/** The kernel's kill for lack of memory looks like a stop by its exit code. */
const ranOutOfMemory = (c: DockerContainer) => c.oomKilled && c.exitCode === 137;

/** "Up 3 d", "Failed (1) 4 min ago", "Stopped 2 h ago", "Restarting", "Paused", "Created"; now is the server's clock. */
export function statusText(c: DockerContainer, now: number): string {
  switch (c.state) {
    case "running":
      return `Up ${span(now - c.startedAt)}`;
    case "exited": {
      const what = ranOutOfMemory(c) ? "Out of memory" : STOPPED.has(c.exitCode) ? "Stopped" : c.exitCode === 0 ? "Finished" : `Failed (${c.exitCode})`;
      return c.finishedAt > 0 ? `${what} ${span(now - c.finishedAt)} ago` : what;
    }
    case "paused":
      return "Paused";
    case "restarting":
      return "Restarting";
    case "removing":
      return "Removing";
    case "created":
      return "Created";
    case "dead":
      return "Dead";
    default:
      return c.state;
  }
}

/** How a container is doing, for its dot. */
export type Tone = "ok" | "warn" | "bad" | "off";
export function toneOf(c: DockerContainer): Tone {
  switch (c.state) {
    case "running":
      if (c.health === "unhealthy") return "bad";
      if (c.health === "starting") return "warn";
      return "ok";
    case "restarting":
    case "paused":
      return "warn";
    case "dead":
      return "bad";
    case "exited":
      return !ranOutOfMemory(c) && (c.exitCode === 0 || STOPPED.has(c.exitCode)) ? "off" : "bad";
    default:
      return "off";
  }
}

/** How a whole project is doing: its worst container, "off" only when nothing of it runs. */
export function groupTone(g: DockerGroup): Tone {
  const tones = g.containers.map(toneOf);
  return (["bad", "warn", "ok"] as const).find((t) => tones.includes(t)) ?? "off";
}

/** The list in the order it is worth looking at. Empty sections are left out. */
export function sections(groups: DockerGroup[]): { title: string; groups: DockerGroup[] }[] {
  // A health check that is still starting is part of every restart; the project stays where it is.
  const trouble = (c: DockerContainer) => toneOf(c) === "bad" || (toneOf(c) === "warn" && c.health !== "starting");
  const place = (g: DockerGroup) =>
    g.containers.some(trouble) ? "Needs attention" : groupTone(g) === "off" ? "Stopped" : "Running";
  return ["Needs attention", "Running", "Stopped"]
    .map((title) => ({ title, groups: groups.filter((g) => place(g) === title) }))
    .filter((s) => s.groups.length > 0);
}

/** "0.3 %", "12 %": the small loads are the usual ones, and 0 % says nothing about them. */
export function cpuText(percent: number): string {
  return `${percent < 9.95 ? percent.toFixed(1) : Math.round(percent)} %`;
}

/** Published ports worth showing: one per host port, IPv4 and IPv6 bindings of the same port as one. */
export function shownPorts(c: DockerContainer): DockerPort[] {
  const seen = new Set<string>();
  return c.ports.filter((p) => {
    if (p.hostPort <= 0) return false;
    const key = `${p.hostPort}/${p.protocol}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** ":443 → 443", or ":8080" when both sides are the same. UDP says so. */
export function portLabel(p: DockerPort): string {
  const ports = p.hostPort === p.containerPort ? `:${p.hostPort}` : `:${p.hostPort} → ${p.containerPort}`;
  return p.protocol && p.protocol !== "tcp" ? `${ports} ${p.protocol}` : ports;
}

/** Well-known ports of mail, SSH, databases and queues: TCP, but nothing a browser can show. */
const NOT_WEB = new Set([21, 22, 25, 53, 110, 143, 465, 587, 853, 993, 995, 1883, 3306, 4190, 5432, 5672, 6379, 27017]);

/** Whether a browser could open it: TCP, and not known to speak something else. */
export function canOpen(p: DockerPort): boolean {
  return p.protocol === "tcp" && !NOT_WEB.has(p.hostPort) && !NOT_WEB.has(p.containerPort);
}

/** The address on the server a tunnel has to reach: loopback for a port bound to every address. */
export function targetHost(p: DockerPort): string {
  return p.hostIp === "" || p.hostIp === "0.0.0.0" || p.hostIp === "::" ? "127.0.0.1" : p.hostIp;
}

/** Local ports to try for a tunnel, best first: the same one, or 8000 above it for a privileged one. */
export function localPorts(hostPort: number): number[] {
  const first = hostPort < 1024 ? hostPort + 8000 : hostPort;
  const out: number[] = [];
  for (let port = first; port <= 65535 && out.length < 10; port++) out.push(port);
  return out;
}

/** The URL behind the tunnel; https for 443 and 8443 on either side. */
export function portUrl(p: DockerPort, localPort: number): string {
  const tls = [p.hostPort, p.containerPort].some((x) => x === 443 || x === 8443);
  const scheme = tls ? "https" : "http";
  const defaultPort = tls ? 443 : 80;
  const port = localPort === defaultPort ? "" : `:${localPort}`;
  return `${scheme}://127.0.0.1${port}`;
}
