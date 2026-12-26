import { describe, expect, it } from "vitest";
import { levelOf, loadLevel, percentOf, uptimeText } from "./pulse";

describe("levels", () => {
  it("rise at their limits", () => {
    expect([0, 69.9, 70, 89.9, 90, 100].map((n) => levelOf("cpu", n))).toEqual(["ok", "ok", "warn", "warn", "bad", "bad"]);
    expect([79, 80, 92].map((n) => levelOf("memory", n))).toEqual(["ok", "warn", "bad"]);
    expect([84, 85, 95].map((n) => levelOf("disk", n))).toEqual(["ok", "warn", "bad"]);
  });

  it("measure the load against the cores, and take an unknown count as one", () => {
    expect([3.9, 4, 8].map((n) => loadLevel(n, 4))).toEqual(["ok", "warn", "bad"]);
    expect(loadLevel(1.5, 0)).toBe("warn");
  });
});

it("percentOf stays between 0 and 100, also without a whole", () => {
  expect([percentOf(1, 4), percentOf(5, 4), percentOf(-1, 4), percentOf(1, 0)]).toEqual([25, 100, 0, 0]);
});

it("uptimeText shows the two largest units", () => {
  expect([20, 200, 15_120, 3_211_920].map(uptimeText)).toEqual(["under a minute", "3 min", "4 h 12 min", "37 d 4 h"]);
});
