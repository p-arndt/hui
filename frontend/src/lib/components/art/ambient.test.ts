import { expect, test } from "vitest";
import { blur, saturateBy } from "./ambient";

test("blur keeps an even colour and thins out only towards the edges", () => {
  const [w, h] = [60, 40];
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set([200, 100, 50, 255], i);
  blur(data, w, h, 4);
  const at = (x: number, y: number) => [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
  expect(at(30, 20)).toEqual([200, 100, 50, 255]);
  const edge = at(0, 20);
  expect(edge.slice(0, 3)).toEqual([200, 100, 50]);
  expect(edge[3]).toBeGreaterThan(125);
  expect(edge[3]).toBeLessThan(150);
});

test("saturateBy leaves greys alone and spreads colours", () => {
  const data = new Uint8ClampedArray([90, 90, 90, 255, 120, 90, 60, 255]);
  saturateBy(data, 1.5);
  expect([...data.slice(0, 4)]).toEqual([90, 90, 90, 255]);
  expect(data[4]).toBeGreaterThan(120);
  expect(data[6]).toBeLessThan(60);
});
