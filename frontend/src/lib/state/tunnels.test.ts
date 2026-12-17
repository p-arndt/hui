import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Host, TunnelInfo } from "$bindings/hui/services/index";

const session = vi.hoisted(() => ({
  Tunnels: vi.fn(),
  StartTunnel: vi.fn(),
  StopTunnel: vi.fn(),
}));
const meta = vi.hoisted(() => ({ value: {} as Record<string, { name?: string; autoStart?: boolean }> }));

vi.mock("$bindings/hui/services/index", () => ({
  SessionService: session,
  HostService: {},
  Forward: class {},
}));
vi.mock("$lib/state/settings.svelte", () => ({
  settings: { tunnelMetaFor: (_a: string, key: string) => meta.value[key] ?? {}, setTunnelMeta: vi.fn() },
  tunnelKey: (f: { id: number }) => String(f.id),
}));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn() } }));

const { Tunnels } = await import("./tunnels.svelte");

const info = (alias: string, id: number, p: Partial<TunnelInfo> = {}) =>
  ({ alias, forward: { id, bindPort: 8000 + id, targetPort: 80 }, running: false, error: "", listen: "", ...p }) as unknown as TunnelInfo;

function store(aliases: string[], current: string | null = null) {
  const host = {
    hosts: aliases.map((alias) => ({ alias }) as Host),
    currentAlias: current,
    ensureConnected: vi.fn(async () => true),
  };
  const t = new Tunnels();
  t.attach(host);
  return { t, host };
}

beforeEach(() => {
  vi.clearAllMocks();
  meta.value = {};
});

describe("update", () => {
  it("adds a new tunnel and replaces a known one in place", () => {
    const { t } = store(["db"]);
    t.update(info("db", 1));
    t.update(info("db", 2));
    t.update(info("db", 1, { running: true }));
    expect(t.byHost.db.map((x) => [x.forward.id, x.running])).toEqual([
      [1, true],
      [2, false],
    ]);
  });
});

describe("loadAll", () => {
  it("drops hosts that are gone and does not overwrite a newer event", async () => {
    const { t } = store(["db", "web"]);
    t.byHost = { db: [], gone: [info("gone", 9)] };
    let release!: (v: TunnelInfo[]) => void;
    session.Tunnels.mockImplementation((alias: string) =>
      alias === "db" ? new Promise<TunnelInfo[]>((r) => (release = r)) : Promise.resolve([info("web", 3)]),
    );
    const done = t.loadAll(["db", "web"]);
    expect("gone" in t.byHost).toBe(false);
    // An event for db lands while the bulk load is still out.
    t.update(info("db", 1, { running: true }));
    release([info("db", 1, { running: false })]);
    await done;
    expect(t.byHost.db[0].running).toBe(true);
    expect(t.byHost.web.map((x) => x.forward.id)).toEqual([3]);
  });
});

describe("autoStart", () => {
  it("starts only stopped forwards marked to start on connect", async () => {
    const { t } = store(["db"]);
    meta.value = { "1": { autoStart: true }, "2": { autoStart: true } };
    session.Tunnels.mockResolvedValue([info("db", 1), info("db", 2, { running: true }), info("db", 3)]);
    session.StartTunnel.mockResolvedValue(undefined);
    await t.autoStart("db");
    expect(session.StartTunnel.mock.calls).toEqual([["db", 1]]);
  });

  it("does not throw when a start fails", async () => {
    const { t } = store(["db"]);
    meta.value = { "1": { autoStart: true } };
    session.Tunnels.mockResolvedValue([info("db", 1)]);
    session.StartTunnel.mockRejectedValue(new Error("port taken"));
    await expect(t.autoStart("db")).resolves.toBeUndefined();
  });
});

describe("start", () => {
  it("does nothing when the host does not connect", async () => {
    const { t, host } = store(["db"]);
    host.ensureConnected.mockResolvedValue(false);
    await t.start("db", 1);
    expect(session.StartTunnel).not.toHaveBeenCalled();
  });
});

describe("renamed and dropped", () => {
  it("move the popover's focus with the host and forget its list", () => {
    const { t } = store(["db"]);
    t.byHost = { db: [info("db", 1)] };
    t.forAlias = "db";
    t.renamed("db", "pg");
    expect(t.byHost).toEqual({});
    expect(t.forAlias).toBe("pg");
    t.byHost = { pg: [] };
    t.dropped("pg");
    expect(t.forAlias).toBeNull();
    expect(t.byHost).toEqual({});
  });
});

describe("defaultHost", () => {
  it("offers the current host, else the only one, but only while no tunnel exists", () => {
    expect(store(["a", "b"], "b").t.defaultHost()).toBe("b");
    expect(store(["a"]).t.defaultHost()).toBe("a");
    expect(store(["a", "b"]).t.defaultHost()).toBeNull();
    const { t } = store(["a"], "a");
    t.byHost = { a: [info("a", 1)] };
    expect(t.defaultHost()).toBeNull();
  });
});

describe("label, running, failed", () => {
  it("read the per-host state", () => {
    const { t } = store(["db"]);
    meta.value = { "1": { name: "postgres" } };
    t.byHost = { db: [info("db", 1, { running: true }), info("db", 2, { error: "refused" }), info("db", 3)] };
    expect(t.label("db", t.byHost.db[0].forward)).toBe("postgres");
    expect(t.label("db", t.byHost.db[1].forward)).toBe("8002 → 80");
    expect(t.running("db")).toBe(1);
    expect(t.failed("db").map((x) => x.forward.id)).toEqual([2]);
    expect(t.running("nope")).toBe(0);
  });
});

describe("attach", () => {
  it("is required before anything that needs the workspace", async () => {
    await expect(new Tunnels().start("db", 1)).rejects.toThrow(/not attached/);
  });
});
