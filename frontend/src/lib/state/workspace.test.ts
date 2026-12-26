import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tab } from "./workspace.svelte";

const session = vi.hoisted(() => ({
  Connect: vi.fn(),
  ConnectTrusting: vi.fn(),
  OpenShell: vi.fn(),
  Write: vi.fn(async () => {}),
  CloseShell: vi.fn(async () => {}),
}));

vi.mock("$bindings/hui/services/index", () => ({
  SessionService: session,
  HostService: {},
  SettingsService: {},
  WindowService: {},
  ConnStatus: { StatusConnected: "connected", StatusLost: "lost", StatusIdle: "idle" },
  OrderUpdate: class {},
  Forward: class {},
}));
vi.mock("@wailsio/runtime", () => ({ Events: { On: () => () => {}, Emit: () => {} } }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() } }));

const { ws } = await import("./workspace.svelte");

const asleep = (id: string, alias: string): Tab =>
  ({ id, key: id, kind: "shell", alias, title: alias, exited: false, asleep: true }) as Tab;

/** One group per tab, so every tab is on screen. */
function restore(...tabs: Tab[]) {
  const groups = Object.fromEntries(tabs.map((t) => [`g-${t.id}`, { id: `g-${t.id}`, tabIds: [t.id], activeId: t.id }]));
  const leaves = Object.keys(groups).map((id) => ({ kind: "group" as const, id }));
  ws.restore({
    tabs,
    groups,
    layout: leaves.length > 1 ? { kind: "split", id: "s", dir: "row", children: leaves } : leaves[0],
    focusedId: leaves[0].id,
  });
}
const sleeping = () => ws.tabs.filter((t) => t.asleep).map((t) => t.alias);

beforeEach(() => {
  vi.clearAllMocks();
  ws.statuses = {};
  let n = 0;
  session.OpenShell.mockImplementation(async () => `shell-${++n}`);
  session.Connect.mockImplementation(async (alias: string) => ({ kind: "hostkey", hostname: alias, fingerprint: `fp-${alias}`, keyType: "ed25519" }));
  session.ConnectTrusting.mockImplementation(async (alias: string) => {
    ws.statuses = { ...ws.statuses, [alias]: "connected" };
    return { kind: "ok" };
  });
});

describe("host key prompts of several restored tabs", () => {
  it("asks once for one host and wakes every tab that waited", async () => {
    restore(asleep("a", "web"), asleep("b", "web"));
    await Promise.all([ws.wake("a"), ws.wake("b")]);
    await ws.trustHostKey();
    expect(session.ConnectTrusting).toHaveBeenCalledTimes(1);
    expect(sleeping()).toEqual([]);
    expect(ws.hostKey).toBeNull();
  });

  it("asks for two hosts one after the other", async () => {
    restore(asleep("a", "web"), asleep("b", "db"));
    await Promise.all([ws.wake("a"), ws.wake("b")]);
    expect(ws.hostKey?.alias).toBe("web");
    const trusting = ws.trustHostKey();
    // A second click of a double click must not reach the next host.
    expect(ws.hostKey).toBeNull();
    await ws.trustHostKey();
    await trusting;
    expect(session.ConnectTrusting.mock.calls).toEqual([["web", "fp-web"]]);
    expect(ws.hostKey?.alias).toBe("db");
    await ws.trustHostKey();
    expect(sleeping()).toEqual([]);
  });

  it("goes on to the next host after one is refused, however often the dialog reports it", async () => {
    restore(asleep("a", "web"), asleep("b", "db"));
    await Promise.all([ws.wake("a"), ws.wake("b")]);
    ws.dismissHostKey();
    ws.dismissHostKey();
    await tick();
    expect(ws.hostKey?.alias).toBe("db");
    await ws.trustHostKey();
    expect(sleeping()).toEqual(["web"]);
  });
});

it("going to a host tries its restored tab again when that is already on screen", async () => {
  session.Connect.mockRejectedValueOnce(new Error("unreachable"));
  restore(asleep("a", "web"));
  await ws.wake("a");
  expect(sleeping()).toEqual(["web"]);
  session.Connect.mockResolvedValueOnce({ kind: "ok" });
  ws.resume("web");
  await vi.waitFor(() => expect(sleeping()).toEqual([]));
  expect(ws.tabs).toHaveLength(1);
});

it("gives a new shell the lowest free number after a middle tab was closed", async () => {
  restore({ ...asleep("a", "web"), title: "web" }, { ...asleep("b", "web"), title: "web (2)" }, { ...asleep("c", "web"), title: "web (3)" });
  ws.statuses = { web: "connected" };
  ws.closeTab("b");
  await ws.openShell("web");
  expect(ws.tabs.map((t) => t.title).sort()).toEqual(["web", "web (2)", "web (3)"]);
});
