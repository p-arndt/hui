import { afterEach, beforeEach, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ Pulse: vi.fn() }));
vi.mock("$bindings/hui/services/index", () => ({ SessionService: session }));

const { MISSES, POLL, Pulses, SECOND, STALE } = await import("./pulse.svelte");

const reading = (cpu: number) => ({ supported: true, cpu });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  session.Pulse.mockReset();
});
afterEach(() => void vi.useRealTimers());

it("reads a second time soon for the CPU share, then at the normal pace", async () => {
  session.Pulse.mockResolvedValue(reading(-1));
  const p = new Pulses();
  const stop = p.watch("web");
  await pass(SECOND);
  expect(session.Pulse).toHaveBeenCalledTimes(2);
  await pass(POLL - 1);
  expect(session.Pulse).toHaveBeenCalledTimes(2);
  await pass(1);
  expect(session.Pulse).toHaveBeenCalledTimes(3);
  stop();
  await pass(POLL * 3);
  expect(session.Pulse).toHaveBeenCalledTimes(3);
});

it("waits for a slow answer instead of asking again, and drops one that comes after the end", async () => {
  let answer!: (p: unknown) => void;
  session.Pulse.mockReturnValueOnce(new Promise((r) => (answer = r)));
  const p = new Pulses();
  const stop = p.watch("web");
  await pass(POLL * 5);
  expect(session.Pulse).toHaveBeenCalledTimes(1);
  stop();
  answer(reading(5));
  await pass(POLL);
  expect(p.byHost).toEqual({});
  expect(session.Pulse).toHaveBeenCalledTimes(1);
});

it("asks a host that cannot tell only once and shows nothing", async () => {
  session.Pulse.mockResolvedValue({ supported: false });
  const p = new Pulses();
  p.watch("router");
  await pass(POLL * 5);
  expect(session.Pulse).toHaveBeenCalledTimes(1);
  expect(p.byHost).toEqual({});
});

it("keeps the last reading over a few failures, not for good", async () => {
  session.Pulse.mockResolvedValueOnce(reading(5)).mockRejectedValue(new Error("busy"));
  const p = new Pulses();
  const stop = p.watch("web");
  await pass(POLL * (MISSES - 1));
  expect(p.byHost.web).toEqual(reading(5));
  await pass(POLL);
  expect(p.byHost).toEqual({});
  stop();
});

it("shows a recent reading at once when the host comes back into view, but not an old one", async () => {
  const p = new Pulses();
  session.Pulse.mockResolvedValueOnce(reading(5)).mockReturnValue(new Promise(() => {}));
  const first = p.watch("web");
  await pass(0);
  first();
  p.watch("web")();
  expect(p.byHost.web).toEqual(reading(5));
  await pass(STALE + 1);
  p.watch("web")();
  expect(p.byHost).toEqual({});
});
