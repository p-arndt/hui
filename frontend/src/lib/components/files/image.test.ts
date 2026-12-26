import { describe, expect, it } from "vitest";
import { fromBase64, imageLabel, svgSource } from "./image";

const utf8 = (s: string) => new TextEncoder().encode(s);

describe("fromBase64", () => {
  it("keeps every byte", () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(fromBase64(btoa(String.fromCharCode(...bytes)))).toEqual(bytes);
    expect(fromBase64("")).toEqual(new Uint8Array());
  });
});

describe("svgSource", () => {
  it("returns the text, byte order mark included", () => {
    expect(svgSource(utf8("<svg>ü</svg>"))).toBe("<svg>ü</svg>");
    const bom = String.fromCharCode(0xfeff);
    expect(svgSource(utf8(bom + "<svg/>"))).toBe(bom + "<svg/>");
  });

  it("offers no source that a save would damage or that is too large to edit", () => {
    expect(svgSource(Uint8Array.from([0x3c, 0xfc, 0x3e]))).toBeNull();
    expect(svgSource(new Uint8Array(512 * 1024 + 1))).toBeNull();
  });
});

describe("imageLabel", () => {
  it("names the format", () => {
    expect(["image/png", "image/svg+xml", "image/x-icon"].map(imageLabel)).toEqual(["PNG", "SVG", "ICO"]);
  });
});
