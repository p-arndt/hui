import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TreeNode } from "./format";

const session = vi.hoisted(() => ({
  ReadText: vi.fn(),
  ReadTail: vi.fn(),
  ReadImage: vi.fn(),
  WriteText: vi.fn(),
  WriteTextSudo: vi.fn(),
}));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn() }));
vi.mock("$bindings/hui/services", () => ({ SessionService: session }));
vi.mock("svelte-sonner", () => ({ toast }));

const { OpenFile } = await import("./open-file.svelte");

const node = (path: string) => ({ path, name: path.slice(path.lastIndexOf("/") + 1), isDir: false }) as TreeNode;
const png = (content: string) => ({ mime: "image/png", data: btoa(content) });
const svg = (content: string) => ({ mime: "image/svg+xml", data: btoa(content) });
const noImage = { mime: "", data: "" };

/** Object URLs handed out and not released yet, with their content. */
const live = new Map<string, Blob>();
let n = 0;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  live.clear();
  vi.spyOn(URL, "createObjectURL").mockImplementation((b) => {
    const url = `blob:${++n}`;
    live.set(url, b as Blob);
    return url;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void live.delete(url));
  session.ReadText.mockRejectedValue(new Error("binary file"));
  session.ReadTail.mockRejectedValue(new Error("binary file"));
  session.ReadImage.mockResolvedValue(noImage);
});
afterEach(() => void vi.useRealTimers());

const open = () => new OpenFile("web", { onsaved: vi.fn() });
async function load(file: InstanceType<typeof OpenFile>, path: string) {
  file.load(node(path));
  await vi.runAllTimersAsync();
}

describe("OpenFile images", () => {
  it("shows an image, without asking for its text first", async () => {
    session.ReadImage.mockResolvedValue(png("pixels"));
    const file = open();
    await load(file, "/a.png");
    expect(file.image).toMatchObject({ mime: "image/png", size: 6 });
    expect([file.text, file.error, file.loading]).toEqual([null, null, false]);
    expect(session.ReadText).not.toHaveBeenCalled();
  });

  it("goes by content: an image with another name, a text named like an image", async () => {
    session.ReadImage.mockResolvedValueOnce(png("pixels"));
    const file = open();
    await load(file, "/upload.bin");
    expect(file.image?.mime).toBe("image/png");

    session.ReadText.mockResolvedValueOnce("just text");
    await load(file, "/notes.png");
    expect([file.image, file.text]).toEqual([null, "just text"]);
  });

  it("keeps the binary error for what is no image, and says when one is too large", async () => {
    const file = open();
    await load(file, "/app.bin");
    expect([file.image, file.error]).toEqual([null, "binary file"]);
    session.ReadImage.mockRejectedValueOnce(new Error("image is larger than 20 MiB"));
    await load(file, "/huge.png");
    expect(file.error).toBe("image is larger than 20 MiB");
  });

  it("never shows an image that arrives after the user moved on", async () => {
    let arrive!: (v: unknown) => void;
    session.ReadImage.mockReturnValueOnce(new Promise((r) => (arrive = r))).mockResolvedValueOnce(png("second"));
    const file = open();
    await load(file, "/first.png");
    await load(file, "/second.png");
    arrive(png("first"));
    await vi.runAllTimersAsync();
    expect(await live.get(file.image!.url)!.text()).toBe("second");
    expect(live.size).toBe(1);
  });

  it("releases the image when another file opens and when it closes", async () => {
    session.ReadImage.mockResolvedValue(png("pixels"));
    const file = open();
    await load(file, "/a.png");
    await load(file, "/b.png");
    expect([...live.keys()]).toEqual([file.image!.url]);
    file.close();
    expect(live.size).toBe(0);
  });

  it("gives an SVG its source and draws the edited text", async () => {
    session.ReadImage.mockResolvedValue(svg("<svg/>"));
    const file = open();
    await load(file, "/logo.svg");
    expect([file.text, file.source]).toEqual(["<svg/>", false]);
    file.showSource(true, "<svg/>");
    file.showSource(false, "<svg><g/></svg>");
    expect(await live.get(file.image!.url)!.text()).toBe("<svg><g/></svg>");
    expect(live.size).toBe(1);
  });
});

describe("OpenFile loading", () => {
  it("fetches a clicked file at once, and only the last while moving on quickly", async () => {
    session.ReadText.mockResolvedValue("text");
    const file = open();
    file.load(node("/a.yml"));
    await vi.advanceTimersByTimeAsync(0);
    expect(file.text).toBe("text");
    for (const p of ["/b.yml", "/c.yml", "/d.yml"]) {
      file.load(node(p));
      await vi.advanceTimersByTimeAsync(30);
    }
    await vi.runAllTimersAsync();
    expect(session.ReadText.mock.calls.map((c) => c[1])).toEqual(["/a.yml", "/d.yml"]);
  });
});

describe("OpenFile fetching ahead", () => {
  const listed = (path: string, mode = "-rw-r--r--", size = 100) => ({ ...node(path), entry: { mode, size } }) as TreeNode;

  it("uses the text fetched before the click, once and only while it is fresh", async () => {
    session.ReadText.mockResolvedValue("text");
    const file = open();
    file.prefetch(listed("/a.yml"));
    await load(file, "/a.yml");
    expect(file.text).toBe("text");
    expect(session.ReadText).toHaveBeenCalledTimes(1);
    await load(file, "/a.yml");
    expect(session.ReadText).toHaveBeenCalledTimes(2);

    file.prefetch(listed("/b.yml"));
    await vi.advanceTimersByTimeAsync(5000);
    await load(file, "/b.yml");
    expect(session.ReadText).toHaveBeenCalledTimes(4);
  });

  it("leaves alone what could block the server or is large", () => {
    const file = open();
    file.prefetch(listed("/pipe", "prw-r--r--"));
    file.prefetch(listed("/link", "Lrwxrwxrwx"));
    file.prefetch(listed("/proc/kmsg", "-r--------", 0));
    file.prefetch(listed("/big.log", "-rw-r--r--", 400_000));
    expect(session.ReadText).not.toHaveBeenCalled();
  });
});

describe("OpenFile saving with sudo", () => {
  const denied = new Error("save /etc/a.conf: sftpx: create /etc/a.conf: permission denied");
  const sudoCalls = () => session.WriteTextSudo.mock.calls.map((c) => c[3]);

  async function opened() {
    session.ReadText.mockResolvedValue("old");
    session.WriteText.mockRejectedValue(denied);
    const file = open();
    await load(file, "/etc/a.conf");
    file.dirty = true;
    return file;
  }
  /** Starts a save and waits until it is through or asks. */
  async function save(file: InstanceType<typeof OpenFile>, quiet = false) {
    const result = file.save("new", quiet).then(
      () => "saved",
      () => "failed",
    );
    await vi.runAllTimersAsync();
    return result;
  }

  it("offers sudo, and saves without a password where none is needed", async () => {
    const file = await opened();
    session.WriteTextSudo.mockResolvedValue({ kind: "ok" });
    const result = file.save("new");
    await vi.runAllTimersAsync();
    expect([file.sudo.open, file.sudo.path, file.sudo.needsPassword]).toEqual([true, "/etc/a.conf", false]);
    expect(session.WriteTextSudo).not.toHaveBeenCalled();
    await file.sudo.submit("");
    await result;
    expect(session.WriteTextSudo).toHaveBeenCalledExactlyOnceWith("web", "/etc/a.conf", "new", "");
    expect(file.sudo.open).toBe(false);
    expect(toast.success).toHaveBeenCalledWith("Saved a.conf with sudo");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("asks for a password and lets a wrong one be corrected", async () => {
    const file = await opened();
    session.WriteTextSudo
      .mockResolvedValueOnce({ kind: "password" })
      .mockResolvedValueOnce({ kind: "wrong" })
      .mockResolvedValueOnce({ kind: "ok" });
    const result = file.save("new");
    await vi.runAllTimersAsync();
    await file.sudo.submit("");
    expect([file.sudo.needsPassword, file.sudo.error]).toEqual([true, null]);
    await file.sudo.submit("typo");
    expect([file.sudo.open, file.sudo.needsPassword]).toEqual([true, true]);
    expect(file.sudo.error).toContain("Wrong password");
    await file.sudo.submit("right");
    await result;
    expect(sudoCalls()).toEqual(["", "typo", "right"]);
  });

  it("keeps the question open with the reason when sudo can't, and rejects quietly on cancel", async () => {
    const file = await opened();
    session.WriteTextSudo.mockRejectedValue(new Error("save /etc/a.conf: sudo is not installed on the server"));
    const result = file.save("new").then(
      () => "saved",
      () => "failed",
    );
    await vi.runAllTimersAsync();
    await file.sudo.submit("");
    expect([file.sudo.open, file.sudo.error]).toEqual([true, "sudo is not installed on the server"]);
    file.sudo.cancel();
    expect(await result).toBe("failed");
    expect([file.sudo.open, file.saving, file.dirty]).toEqual([false, false, true]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("does not ask for other failures", async () => {
    const file = await opened();
    session.WriteText.mockRejectedValue(new Error("connection lost"));
    expect(await save(file)).toBe("failed");
    expect(file.sudo.open).toBe(false);
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("never asks from auto save, which says so once and then stays away", async () => {
    const file = await opened();
    expect(await save(file, true)).toBe("failed");
    expect(await save(file, true)).toBe("failed");
    expect(file.sudo.open).toBe(false);
    expect(session.WriteText).toHaveBeenCalledOnce();
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("hands the unsaved-changes question back to the user when auto save may not write", async () => {
    const file = await opened();
    file.follow(node("/etc/b.conf"));
    const stay = await file.resolvePending("autosave", (quiet) => file.save("new", quiet));
    expect([stay, file.pending?.path, file.denied, file.sudo.open]).toEqual(["/etc/a.conf", "/etc/b.conf", true, false]);
    expect(await file.resolvePending("discard", async () => {})).toBe("/etc/b.conf");
    expect([file.node?.path, file.denied]).toEqual(["/etc/b.conf", false]);
  });
});
