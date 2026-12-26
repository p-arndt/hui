// Auto-reconnect as the workspace wires it up: what starts it, what it brings back and what ends it.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Tab } from "./workspace.svelte";

const session = vi.hoisted(() => ({
  Status: vi.fn(async () => ({})),
  Tunnels: vi.fn(async () => []),
  Latency: vi.fn(async () => 5),
  Connect: vi.fn(),
  Reconnect: vi.fn(),
  Retry: vi.fn(),
  CancelRetry: vi.fn(async () => {}),
  Disconnect: vi.fn(async () => {}),
  OpenShell: vi.fn(),
  OpenCommand: vi.fn(),
  Write: vi.fn(async () => {}),
  CloseShell: vi.fn(async () => {}),
}));
const listeners = vi.hoisted(() => new Map<string, (ev: { data: unknown }) => void>());
const toast = vi.hoisted(() => ({ error: vi.fn(), warning: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));

vi.mock("$bindings/hui/services/index", () => ({
  SessionService: session,
  HostService: { List: async () => [], Folders: async () => [], FolderJumps: async () => ({}) },
  SettingsService: {},
  WindowService: {},
  ConnStatus: { StatusConnected: "connected", StatusLost: "lost", StatusIdle: "idle", StatusConnecting: "connecting" },
  OrderUpdate: class {},
  Forward: class {},
}));
vi.mock("@wailsio/runtime", () => ({
  Events: {
    On: (name: string, fn: (ev: { data: unknown }) => void) => {
      listeners.set(name, fn);
      return () => listeners.delete(name);
    },
    Emit: () => {},
  },
}));
vi.mock("svelte-sonner", () => ({ toast }));
vi.stubGlobal("window", new EventTarget());

const { ws } = await import("./workspace.svelte");
const { settings } = await import("./settings.svelte");

const conn = (alias: string, status: string, more: object = {}) =>
  listeners.get("conn:status")!({ data: { alias, status, error: "", shells: null, tunnels: 0, ...more } });
const tab = (id: string, more: Partial<Tab> = {}): Tab => ({ id, key: id, kind: "shell", alias: "web", title: id, exited: false, ...more });

function show(...tabs: Tab[]) {
  ws.restore({ tabs, groups: { g: { id: "g", tabIds: tabs.map((t) => t.id), activeId: tabs[0]?.id ?? null } }, layout: { kind: "group", id: "g" }, focusedId: "g" });
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let clock = Date.now();
let stop: () => void;
beforeEach(() => {
  // Well apart, or a test would go on with the pauses the one before it had reached.
  vi.useFakeTimers({ now: (clock += 3_600_000) });
  vi.clearAllMocks();
  let n = 0;
  session.OpenShell.mockImplementation(async () => `new-${++n}`);
  session.OpenCommand.mockImplementation(async () => `cmd-${++n}`);
  session.Retry.mockResolvedValue({ kind: "unreachable", error: "" });
  settings.autoReconnect = true;
  ws.statuses = { web: "connected" };
  stop = ws.init();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

it("brings back what the connection took down, and only that, without a toast", async () => {
  show(tab("a", { cwd: "/srv" }), tab("b", { exited: true }), tab("c", { kind: "editor", path: "/etc/hosts" }));
  conn("web", "lost", { shells: ["a", "c"] });
  expect(ws.statuses.web).toBe("reconnecting");
  expect(ws.tabs.map((t) => [t.exited, !!t.lost])).toEqual([[true, true], [true, false], [true, true]]);

  session.Retry.mockResolvedValueOnce({ kind: "ok", error: "" });
  await pass(2000);
  expect(ws.statuses.web).toBe("connected");
  expect(ws.tabs.map((t) => [t.id, t.exited, !!t.lost])).toEqual([["new-1", false, false], ["b", true, false], ["cmd-2", false, false]]);
  expect(session.Write).toHaveBeenCalledWith("new-1", "cd -- '/srv'\r");
  expect(toast.error).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});

it("leaves a host alone whose shells had all exited", async () => {
  show(tab("a", { exited: true }));
  conn("web", "lost");
  await pass(60_000);
  expect(session.Retry).not.toHaveBeenCalled();
  expect(ws.statuses.web).toBe("lost");
  expect(toast.error).toHaveBeenCalledTimes(1);
});

it("retries for a running tunnel or a files tab alone", () => {
  conn("web", "lost", { tunnels: 1 });
  expect(ws.statuses.web).toBe("reconnecting");
  show(tab("f", { kind: "files", alias: "db" }));
  conn("db", "lost");
  expect(ws.statuses.db).toBe("reconnecting");
});

it("does nothing by itself when the setting is off", async () => {
  settings.autoReconnect = false;
  show(tab("a"));
  conn("web", "lost", { shells: ["a"] });
  await pass(60_000);
  expect(session.Retry).not.toHaveBeenCalled();
  expect(ws.statuses.web).toBe("lost");
  expect(toast.error).toHaveBeenCalledTimes(1);
});

it("says so when a login is needed, and its button starts the normal reconnect", async () => {
  show(tab("a"));
  conn("web", "lost", { shells: ["a"] });
  session.Retry.mockResolvedValueOnce({ kind: "answer", error: "" });
  await pass(2000);
  expect(ws.statuses.web).toBe("lost");
  expect(toast.error).toHaveBeenCalledTimes(1);
  session.Reconnect.mockResolvedValueOnce({ kind: "ok" });
  toast.error.mock.calls[0][1].action.onClick();
  await pass(0);
  expect(session.Reconnect).toHaveBeenCalledWith("web");
  expect(ws.tabs[0]).toMatchObject({ id: "new-1", exited: false, lost: false });
});

it("ends with the last tab, a cancel or a disconnect", async () => {
  for (const end of [() => ws.closeTab("a"), () => ws.stopReconnecting("web"), () => ws.disconnect("web")]) {
    show(tab("a"));
    ws.statuses = { web: "connected" };
    conn("web", "lost", { shells: ["a"] });
    expect(ws.statuses.web).toBe("reconnecting");
    void end();
    expect(ws.statuses.web).toBe("lost");
  }
  await pass(120_000);
  expect(session.Retry).not.toHaveBeenCalled();
});

it("goes on after the last tab is closed when there were tunnels", async () => {
  show(tab("a"));
  conn("web", "lost", { shells: ["a"], tunnels: 1 });
  ws.closeTab("a");
  expect(ws.statuses.web).toBe("reconnecting");
  await pass(2000);
  expect(session.Retry).toHaveBeenCalledTimes(1);
});

it("notices a connection that goes again under the attempt that brought it back", async () => {
  ws.tabs = [];
  conn("web", "lost", { tunnels: 1 });
  let answer!: (r: { kind: string; error: string }) => void;
  session.Retry.mockReturnValueOnce(new Promise((r) => (answer = r)));
  await pass(2000);
  conn("web", "connected");
  conn("web", "lost");
  answer({ kind: "ok", error: "" });
  await pass(0);
  expect(ws.statuses.web).toBe("reconnecting");
  await pass(60_000);
  expect(session.Retry.mock.calls.length).toBeGreaterThan(1);
  expect(toast.error).not.toHaveBeenCalled();
});

it("a new shell on the host connects at once and brings the lost ones along", async () => {
  show(tab("a"));
  conn("web", "lost", { shells: ["a"] });
  session.Reconnect.mockImplementationOnce(async () => {
    conn("web", "connected");
    return { kind: "ok" };
  });
  await ws.openShell("web");
  await pass(0);
  expect(session.Connect).not.toHaveBeenCalled();
  expect(ws.tabs.map((t) => t.exited)).toEqual([false, false]);
  await pass(120_000);
  expect(session.Retry).not.toHaveBeenCalled();
});

it("tries at once when the machine wakes or is online again", async () => {
  show(tab("a"));
  conn("web", "lost", { shells: ["a"] });
  await pass(4000);
  const before = session.Retry.mock.calls.length;
  listeners.get("system:wake")!({ data: true });
  expect(session.Retry).toHaveBeenCalledTimes(before + 1);
  await pass(0);
  window.dispatchEvent(new Event("online"));
  expect(session.Retry).toHaveBeenCalledTimes(before + 2);
});

it("never runs a command again that changes something on the server", async () => {
  show(tab("up", { kind: "editor", command: "docker compose up -d", once: true }), tab("logs", { kind: "editor", command: "docker logs -f api" }));
  session.Retry.mockResolvedValue({ kind: "ok", error: "" });
  conn("web", "lost", { shells: ["up", "logs"] });
  await pass(2_000);
  expect(session.OpenCommand.mock.calls.map((c) => c[1])).toEqual(["docker logs -f api"]);

  ws.statuses = { web: "lost" };
  session.Reconnect.mockResolvedValue({ kind: "ok" });
  await ws.reconnect("web");
  expect(session.OpenCommand.mock.calls.map((c) => c[1])).not.toContain("docker compose up -d");
});

/** What the backend does when a lost host cannot be reached: it counts as lost again. */
const unreachable = async () => {
  conn("web", "connecting");
  conn("web", "lost", { error: "connection refused" });
  throw new Error("connection refused");
};

it("goes on after someone tried to use the host in vain", async () => {
  show(tab("a"));
  conn("web", "lost", { shells: ["a"] });
  session.Reconnect.mockImplementationOnce(unreachable);
  await ws.openShell("web");
  expect(toast.error).toHaveBeenCalledTimes(1);
  expect(ws.statuses.web).toBe("reconnecting");
  session.Retry.mockResolvedValue({ kind: "ok", error: "" });
  await pass(2_000);
  expect(ws.tabs.map((t) => t.exited)).toEqual([false]);
});

it("still owes the tabs after a login that failed for another reason", async () => {
  show(tab("a"));
  conn("web", "lost", { shells: ["a"] });
  session.Reconnect.mockImplementationOnce(async () => {
    conn("web", "connecting");
    conn("web", "idle");
    throw new Error("denied");
  });
  await ws.openFiles("web");
  expect(ws.statuses.web).toBe("idle");
  session.Reconnect.mockImplementationOnce(async () => {
    conn("web", "connected");
    return { kind: "ok" };
  });
  await ws.openFiles("web");
  await pass(0);
  expect(session.Connect).not.toHaveBeenCalled();
  expect(ws.tabs[0].exited).toBe(false);
});

it("reports a failed reconnect once when the setting is off", async () => {
  settings.autoReconnect = false;
  show(tab("a"));
  ws.statuses = { web: "lost" };
  session.Reconnect.mockImplementationOnce(unreachable);
  await ws.reconnect("web");
  expect(toast.error).toHaveBeenCalledTimes(1);
  expect(ws.statuses.web).toBe("lost");
});

it("says that a command that changes something was cut off", async () => {
  const up = (more: Partial<Tab> = {}) => tab("up", { kind: "editor", command: "docker compose up -d", once: true, ...more });
  show(up());
  conn("web", "lost", { shells: ["up"] });
  expect(ws.tabs[0]).toMatchObject({ exited: true, lost: true });
  expect(ws.returning(ws.tabs[0])).toBe(false);
  expect(ws.statuses.web).toBe("lost");

  show(up());
  await ws.disconnect("web");
  expect(ws.tabs[0].lost).toBe(true);
  show(up({ exited: true }));
  await ws.disconnect("web");
  expect(ws.tabs[0].lost).toBeFalsy();
});
