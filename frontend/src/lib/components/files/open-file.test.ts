import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TreeNode } from "./format";

const session = vi.hoisted(() => ({
  ReadText: vi.fn(),
  ReadTail: vi.fn(),
  ReadImage: vi.fn(),
  WriteText: vi.fn(),
}));
vi.mock("$bindings/hui/services", () => ({ SessionService: session }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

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
