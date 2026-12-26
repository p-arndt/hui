import { describe, expect, it } from "vitest";
import { dataUrlToBlob, readImage } from "./image-file";

describe("dataUrlToBlob", () => {
  it("keeps the type and every byte", async () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const blob = dataUrlToBlob(`data:image/webp;base64,${btoa(String.fromCharCode(...bytes))}`);
    expect(blob.type).toBe("image/webp");
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
  });
});

describe("readImage", () => {
  it("refuses a type the image store does not take", async () => {
    await expect(readImage(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }), 100)).rejects.toThrow("PNG, JPEG or WebP");
  });
});
