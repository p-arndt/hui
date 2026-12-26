import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ ListDir: vi.fn() }));
vi.mock("$bindings/hui/services", () => ({ SessionService: session }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { Explorer } = await import("./explorer.svelte");

const entry = (name: string, isDir = false) => ({ name, isDir, size: 1, mode: "", modTime: 0 });
const names = (e: InstanceType<typeof Explorer>, dir: string) => e.children.get(dir)?.map((c) => c.name);
const calls = (dir: string) => session.ListDir.mock.calls.filter((c) => c[1] === dir).length;

/** What the server has in each folder. */
let disk: Record<string, ReturnType<typeof entry>[]>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  disk = { "/srv": [entry("app", true)], "/srv/app": [entry("compose.yml")] };
  session.ListDir.mockImplementation(async (_alias: string, dir: string) => {
    if (!disk[dir]) throw new Error("no such folder");
    return [dir, disk[dir]];
  });
});
afterEach(() => void vi.useRealTimers());

async function opened() {
  const e = new Explorer("web", { onroot: vi.fn(), onselect: vi.fn() });
  await e.openRoot("/srv");
  return e;
}

describe("Explorer listings", () => {
  it("joins a listing started before the click", async () => {
    const e = await opened();
    e.prefetch("/srv/app");
    e.prefetch("/srv/app");
    await e.toggle("/srv/app");
    expect(names(e, "/srv/app")).toEqual(["compose.yml"]);
    expect(calls("/srv/app")).toBe(1);
  });

  it("shows a known folder at once and brings an old listing up to date", async () => {
    const e = await opened();
    await e.toggle("/srv/app");
    await e.toggle("/srv/app");
    disk["/srv/app"] = [entry("compose.yml"), entry(".env")];
    vi.advanceTimersByTime(5000);
    const toggled = e.toggle("/srv/app");
    expect(names(e, "/srv/app")).toEqual(["compose.yml"]);
    await toggled;
    expect(names(e, "/srv/app")).toEqual(["compose.yml", ".env"]);
  });

  it("keeps a known folder when the connection fails", async () => {
    const e = await opened();
    await e.toggle("/srv/app");
    await e.toggle("/srv/app");
    vi.advanceTimersByTime(5000);
    session.ListDir.mockRejectedValueOnce(new Error('not connected to "web"'));
    await e.toggle("/srv/app");
    expect(names(e, "/srv/app")).toEqual(["compose.yml"]);
    expect(e.errors.has("/srv/app")).toBe(false);
  });

  it("re-roots at a known folder without waiting, and says when it is gone", async () => {
    const e = await opened();
    await e.toggle("/srv/app");
    delete disk["/srv/app"];
    vi.advanceTimersByTime(5000);
    const moved = e.openRoot("/srv/app");
    expect(e.root).toBe("/srv/app");
    await moved;
    expect(names(e, "/srv/app")).toBeUndefined();
    expect(e.errors.get("/srv/app")).toBe("no such folder");
  });
});
