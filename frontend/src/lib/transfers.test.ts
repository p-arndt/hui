import { describe, expect, it } from "vitest";
import type { Transfer } from "$bindings/hui/services/index";
import { isCancelled, transferWords } from "./transfers";

const t = (p: Partial<Transfer>) => ({ finished: false, error: "", direction: "download", ...p }) as Transfer;

describe("isCancelled", () => {
  it("is true only for a finished transfer whose error says cancelled", () => {
    expect(isCancelled(t({ finished: true, error: "upload cancelled" }))).toBe(true);
    expect(isCancelled(t({ finished: true, error: "Cancelled" }))).toBe(true);
    expect(isCancelled(t({ finished: false, error: "cancelled" }))).toBe(false);
    expect(isCancelled(t({ finished: true, error: "permission denied" }))).toBe(false);
    expect(isCancelled(t({ finished: true }))).toBe(false);
  });
});

describe("transferWords", () => {
  it("names each direction, downloads by default", () => {
    expect(transferWords(t({ direction: "upload" }))).toEqual(["Upload", "Uploading"]);
    expect(transferWords(t({ direction: "copy" }))).toEqual(["Copy", "Copying"]);
    expect(transferWords(t({ direction: "download" }))).toEqual(["Download", "Downloading"]);
  });
});
