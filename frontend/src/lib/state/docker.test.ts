import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DockerContainer, DockerPort, DockerView } from "$bindings/hui/services/index";
import type { DockerGroup } from "$lib/docker";

const session = vi.hoisted(() => ({
  Docker: vi.fn(),
  DockerStats: vi.fn(),
  DockerAction: vi.fn(),
  DockerCommand: vi.fn(),
  DockerComposeCommand: vi.fn(),
  StartTunnel: vi.fn(),
}));
const ws = vi.hoisted(() => ({
  statuses: {} as Record<string, string>,
  hosts: [] as { alias: string }[],
  ensureConnected: vi.fn(),
  openCommand: vi.fn(),
  openFileAt: vi.fn(),
}));
const tun = vi.hoisted(() => ({
  byHost: {} as Record<string, unknown[]>,
  loadAll: vi.fn(),
  load: vi.fn(),
  saveForward: vi.fn(),
  deleteForward: vi.fn(),
  tryOut: vi.fn(),
}));
const browser = vi.hoisted(() => ({ OpenURL: vi.fn() }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));

vi.mock("$bindings/hui/services/index", () => ({ SessionService: session }));
vi.mock("$lib/state/workspace.svelte", () => ({ ws }));
vi.mock("$lib/state/tunnels.svelte", () => ({ tunnels: tun }));
vi.mock("svelte-sonner", () => ({ toast }));
vi.mock("@wailsio/runtime", () => ({ Browser: browser }));

const { DockerHost, POLL } = await import("./docker.svelte");

const box = (id: string, p: Partial<DockerContainer> = {}) =>
  ({
    id,
    name: id,
    image: "",
    state: "running",
    health: "",
    exitCode: 0,
    startedAt: 0,
    finishedAt: 0,
    ports: [],
    project: "",
    service: "",
    workingDir: "",
    configFiles: [],
    envFiles: [],
    ...p,
  }) as DockerContainer;
const view = (containers: DockerContainer[], state = "ok"): DockerView =>
  ({ state, message: "", now: 0, containers }) as DockerView;
const port = (p: Partial<DockerPort> = {}) =>
  ({ hostIp: "", hostPort: 8080, containerPort: 80, protocol: "tcp", ...p }) as DockerPort;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  for (const fn of [...Object.values(session), ...Object.values(tun), ...Object.values(ws), browser.OpenURL, toast.error]) {
    if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
  }
  ws.statuses = { shop: "connected" };
  ws.hosts = [{ alias: "shop" }, { alias: "other" }];
  ws.ensureConnected.mockResolvedValue(true);
  tun.byHost = {};
  nextId = 10;
  tun.saveForward.mockImplementation(async (_a: string, f: Record<string, unknown>) => ({ ...f, id: nextId++ }));
  tun.deleteForward.mockResolvedValue(undefined);
  tun.tryOut.mockReturnValue(() => {});
  session.Docker.mockResolvedValue(view([]));
  session.DockerStats.mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

let nextId = 10;

describe("watch", () => {
  it("reads the list at once, the usage after it, and the list again 5 s after the answer", async () => {
    session.Docker.mockResolvedValue(view([box("web")]));
    session.DockerStats.mockResolvedValue([{ id: "web", cpu: 1, memUsed: 1, memLimit: 2 }]);
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(0);
    expect(session.Docker).toHaveBeenCalledTimes(1);
    expect(session.DockerStats).toHaveBeenCalledTimes(1);
    expect(h.usage.web).toMatchObject({ cpu: 1 });
    await pass(POLL - 1);
    expect(session.Docker).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(session.Docker).toHaveBeenCalledTimes(2);
    stop();
    await pass(POLL * 3);
    expect(session.Docker).toHaveBeenCalledTimes(2);
  });

  it("never reads two at once, so a slow answer is waited for", async () => {
    let answer!: (v: DockerView) => void;
    session.Docker.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(POLL * 4);
    expect(session.Docker).toHaveBeenCalledTimes(1);
    answer(view([]));
    await pass(POLL - 1);
    expect(session.Docker).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(session.Docker).toHaveBeenCalledTimes(2);
    stop();
  });

  it("skips the usage when nothing runs or Docker is not ok", async () => {
    const h = new DockerHost("shop");
    session.Docker.mockResolvedValueOnce(view([box("db", { state: "exited" })]));
    h.watch()();
    await pass(0);
    expect(session.DockerStats).not.toHaveBeenCalled();
    session.Docker.mockResolvedValueOnce(view([box("web")], "denied"));
    const stop = h.watch();
    await pass(0);
    expect(session.DockerStats).not.toHaveBeenCalled();
    stop();
  });

  it("asks a host that refuses only once, until a refresh or a new connection", async () => {
    session.Docker.mockResolvedValue(view([], "denied"));
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(POLL * 5);
    expect(session.Docker).toHaveBeenCalledTimes(1);
    await h.refresh();
    await pass(POLL * 5);
    expect(session.Docker).toHaveBeenCalledTimes(2);
    ws.statuses = { shop: "lost" };
    await pass(POLL);
    ws.statuses = { shop: "connected" };
    await pass(POLL);
    expect(session.Docker).toHaveBeenCalledTimes(3);
    stop();
  });

  it("does not read while the host is not connected, and reads soon after it is", async () => {
    ws.statuses = { shop: "connecting" };
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(0);
    expect(session.Docker).not.toHaveBeenCalled();
    ws.statuses = { shop: "connected" };
    await pass(1_000);
    expect(session.Docker).toHaveBeenCalledTimes(1);
    stop();
  });

  it("keeps the last list over two failures and sets the error at the third", async () => {
    session.Docker.mockResolvedValueOnce(view([box("web")])).mockRejectedValue(new Error("connection reset"));
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(0);
    await pass(POLL);
    await pass(POLL);
    expect(h.error).toBeNull();
    expect(h.view?.containers.map((c) => c.id)).toEqual(["web"]);
    await pass(POLL);
    expect(h.error).toBe("connection reset");
    expect(h.view?.containers.map((c) => c.id)).toEqual(["web"]);
    stop();
  });

  it("shows the error at once when there is no list yet", async () => {
    session.Docker.mockRejectedValue(new Error("no route"));
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(0);
    expect(h.error).toBe("no route");
    expect(h.view).toBeNull();
    stop();
  });

  it("drops the usage of containers that are gone", async () => {
    session.Docker.mockResolvedValueOnce(view([box("web"), box("db")]));
    session.DockerStats.mockResolvedValueOnce([
      { id: "web", cpu: 1, memUsed: 1, memLimit: 2 },
      { id: "db", cpu: 2, memUsed: 1, memLimit: 2 },
    ]);
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(0);
    expect(Object.keys(h.usage).sort()).toEqual(["db", "web"]);
    session.Docker.mockResolvedValueOnce(view([box("web")]));
    session.DockerStats.mockResolvedValueOnce([{ id: "web", cpu: 1, memUsed: 1, memLimit: 2 }]);
    await pass(POLL);
    expect(Object.keys(h.usage)).toEqual(["web"]);
    stop();
  });

  it("lets a late answer after stop change nothing", async () => {
    let answer!: (v: DockerView) => void;
    session.Docker.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(0);
    stop();
    answer(view([box("web")]));
    await pass(POLL * 2);
    expect(h.view).toBeNull();
    expect(session.Docker).toHaveBeenCalledTimes(1);
  });
});

describe("refresh", () => {
  it("reads now, also while a poll is waiting", async () => {
    const h = new DockerHost("shop");
    const stop = h.watch();
    await pass(0);
    expect(session.Docker).toHaveBeenCalledTimes(1);
    await pass(1_000);
    await h.refresh();
    expect(session.Docker).toHaveBeenCalledTimes(2);
    expect(h.refreshing).toBe(false);
    stop();
  });
});

describe("act", () => {
  it("marks the container busy, runs the action, reads again and clears the mark", async () => {
    const h = new DockerHost("shop");
    const web = box("web");
    let finish!: () => void;
    session.DockerAction.mockReturnValueOnce(new Promise<void>((r) => (finish = r)));
    const p = h.act(web, "stop");
    expect(h.busy).toEqual({ web: "stop" });
    await h.act(web, "start");
    expect(session.DockerAction).toHaveBeenCalledTimes(1);
    finish();
    await p;
    expect(session.DockerAction).toHaveBeenCalledWith("shop", "web", "stop");
    expect(session.Docker).toHaveBeenCalledTimes(1);
    expect(h.busy).toEqual({});
  });

  it("toasts a failure and still reads again and clears the mark", async () => {
    session.DockerAction.mockRejectedValue(new Error("permission denied"));
    const h = new DockerHost("shop");
    await h.act(box("web"), "stop");
    expect(toast.error).toHaveBeenCalledWith("Could not stop web", { description: "permission denied" });
    expect(session.Docker).toHaveBeenCalledTimes(1);
    expect(h.busy).toEqual({});
  });
});

describe("opening tabs", () => {
  const group: DockerGroup = { name: "shop", dir: "/srv/shop", configFiles: ["/srv/shop/compose.yml"], envFiles: ["/srv/shop/prod.env"], containers: [], running: 1, total: 1, up: false };

  it("follows logs and opens a shell in a tab", async () => {
    session.DockerCommand.mockResolvedValueOnce("docker logs -f web").mockResolvedValueOnce("docker exec -it web sh");
    const h = new DockerHost("shop");
    await h.openLogs(box("web"));
    expect(session.DockerCommand).toHaveBeenLastCalledWith("shop", "logs", "web");
    expect(ws.openCommand).toHaveBeenLastCalledWith("shop", "web · logs", "docker logs -f web");
    await h.openShell(box("web"));
    expect(session.DockerCommand).toHaveBeenLastCalledWith("shop", "shell", "web");
    expect(ws.openCommand).toHaveBeenLastCalledWith("shop", "web · shell", "docker exec -it web sh");
  });

  it("toasts when the command cannot be built", async () => {
    session.DockerCommand.mockRejectedValue(new Error("no shell"));
    await new DockerHost("shop").openShell(box("web"));
    expect(toast.error).toHaveBeenCalled();
    expect(ws.openCommand).not.toHaveBeenCalled();
  });

  it("runs logs of a project again by itself, but nothing that changes it", async () => {
    session.DockerComposeCommand.mockResolvedValue("docker compose logs");
    const h = new DockerHost("shop");
    await h.compose(group, "logs");
    expect(session.DockerComposeCommand).toHaveBeenLastCalledWith("shop", "logs", {
      name: "shop",
      workingDir: "/srv/shop",
      configFiles: ["/srv/shop/compose.yml"],
      envFiles: ["/srv/shop/prod.env"],
    });
    expect(ws.openCommand).toHaveBeenLastCalledWith("shop", "shop · logs", "docker compose logs", false);
    await h.compose(group, "update");
    expect(ws.openCommand).toHaveBeenLastCalledWith("shop", "shop · update", "docker compose logs", true);
    await h.compose(group, "stop");
    expect(ws.openCommand.mock.calls.at(-1)).toEqual(["shop", "shop · stop", "docker compose logs", true]);
  });

  it("opens the compose file in the files tab", async () => {
    await new DockerHost("shop").editCompose(group);
    expect(ws.openFileAt).toHaveBeenCalledWith("shop", "/srv/shop/compose.yml");
  });

  it("toasts when a project has no compose file", async () => {
    await new DockerHost("shop").editCompose({ ...group, configFiles: [] });
    expect(ws.openFileAt).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });
});

describe("openPort", () => {
  const web = box("web");
  const http = port({ hostIp: "0.0.0.0", hostPort: 8080, containerPort: 80 });
  const forward = (id: number, bindPort: number, running: boolean) => ({
    alias: "shop",
    forward: { id, kind: "local", bindHost: "127.0.0.1", bindPort, targetHost: "127.0.0.1", targetPort: 8080 },
    running,
    error: "",
    listen: "",
  });

  it("reuses a running tunnel to the same target", async () => {
    tun.byHost = { shop: [forward(3, 9090, true)] };
    await new DockerHost("shop").openPort(web, http);
    expect(browser.OpenURL).toHaveBeenCalledWith("http://127.0.0.1:9090");
    expect(tun.saveForward).not.toHaveBeenCalled();
    expect(session.StartTunnel).not.toHaveBeenCalled();
  });

  it("starts a stopped tunnel to the same target", async () => {
    tun.byHost = { shop: [forward(3, 9090, false)] };
    await new DockerHost("shop").openPort(web, http);
    expect(session.StartTunnel).toHaveBeenCalledWith("shop", 3);
    expect(tun.load).toHaveBeenCalledWith("shop");
    expect(browser.OpenURL).toHaveBeenCalledWith("http://127.0.0.1:9090");
    expect(tun.saveForward).not.toHaveBeenCalled();
  });

  it("makes a new tunnel on the same local port and opens it", async () => {
    tun.byHost = { shop: [] };
    await new DockerHost("shop").openPort(web, http);
    expect(tun.loadAll).toHaveBeenCalledWith(["shop", "other"]);
    expect(tun.saveForward).toHaveBeenCalledWith(
      "shop",
      { id: 0, kind: "local", bindHost: "127.0.0.1", bindPort: 8080, targetHost: "127.0.0.1", targetPort: 8080 },
      { name: "web" },
    );
    expect(session.StartTunnel).toHaveBeenCalledWith("shop", 10);
    expect(browser.OpenURL).toHaveBeenCalledWith("http://127.0.0.1:8080");
  });

  it("skips a local port another saved forward on any host already binds", async () => {
    tun.byHost = { other: [forward(7, 8080, false)] };
    await new DockerHost("shop").openPort(web, http);
    expect(tun.saveForward.mock.calls[0][1]).toMatchObject({ bindPort: 8081 });
    expect(browser.OpenURL).toHaveBeenCalledWith("http://127.0.0.1:8081");
  });

  it("deletes a forward that does not start and tries the next port", async () => {
    tun.byHost = { shop: [] };
    session.StartTunnel.mockRejectedValueOnce(new Error("address already in use"));
    await new DockerHost("shop").openPort(web, http);
    expect(tun.deleteForward).toHaveBeenCalledWith("shop", 10);
    expect(tun.saveForward.mock.calls[1][1]).toMatchObject({ bindPort: 8081 });
    expect(session.StartTunnel).toHaveBeenLastCalledWith("shop", 11);
    expect(browser.OpenURL).toHaveBeenCalledWith("http://127.0.0.1:8081");
  });

  it("gives up after 10 ports and toasts", async () => {
    tun.byHost = { shop: [] };
    session.StartTunnel.mockRejectedValue(new Error("listen tcp 127.0.0.1:8080: bind: address already in use"));
    await new DockerHost("shop").openPort(web, http);
    expect(tun.saveForward).toHaveBeenCalledTimes(10);
    expect(tun.deleteForward).toHaveBeenCalledTimes(10);
    expect(browser.OpenURL).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });

  it("does not try other ports when the port is not what is wrong, and says why", async () => {
    tun.byHost = { shop: [] };
    session.StartTunnel.mockRejectedValue(new Error("not connected to \"shop\""));
    await new DockerHost("shop").openPort(web, http);
    expect(tun.saveForward).toHaveBeenCalledTimes(1);
    expect(tun.deleteForward).toHaveBeenCalledWith("shop", 10);
    expect(toast.error).toHaveBeenCalledWith(expect.any(String), { description: 'not connected to "shop"' });
  });
});
