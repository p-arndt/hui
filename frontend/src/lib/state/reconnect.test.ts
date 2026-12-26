import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DROPPED_LIMIT, DROPPED_PAUSE, PAUSES, Reconnector, STEADY } from "./reconnect";

type Answer = { kind: string; error: string };

function setup() {
  const host = {
    retry: vi.fn(async (_alias: string): Promise<Answer> => ({ kind: "unreachable", error: "no route" })),
    abort: vi.fn(),
    waiting: vi.fn(),
    restored: vi.fn(),
    stopped: vi.fn(),
  };
  return { host, r: new Reconnector(host as never, () => 0) };
}
const answer = (kind: string, error = ""): Answer => ({ kind, error });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("tries with growing pauses up to the cap, and keeps going", async () => {
  const { host, r } = setup();
  r.start("web");
  expect(host.waiting.mock.calls).toEqual([["web", true]]);
  for (const [i, pause] of [...PAUSES, PAUSES.at(-1)!].entries()) {
    await pass(pause - 1);
    expect(host.retry).toHaveBeenCalledTimes(i);
    await pass(1);
    expect(host.retry).toHaveBeenCalledTimes(i + 1);
  }
  expect(host.stopped).not.toHaveBeenCalled();
});

it("hands the host back once it is there", async () => {
  const { host, r } = setup();
  host.retry.mockResolvedValueOnce(answer("unreachable")).mockResolvedValueOnce(answer("ok"));
  r.start("web");
  await pass(PAUSES[0] + PAUSES[1]);
  expect(host.restored.mock.calls).toEqual([["web"]]);
  expect(host.waiting).toHaveBeenCalledTimes(1);
  expect(r.has("web")).toBe(false);
  await pass(DROPPED_PAUSE);
  expect(host.retry).toHaveBeenCalledTimes(2);
});

it.each(["answer", "hostkey", "denied", "failed"])("stops for good and says why after %s", async (kind) => {
  const { host, r } = setup();
  host.retry.mockResolvedValue(answer(kind, "why"));
  r.start("web");
  await pass(DROPPED_PAUSE * 2);
  expect(host.retry).toHaveBeenCalledTimes(1);
  expect(host.stopped.mock.calls).toEqual([["web", kind, "why"]]);
  expect(host.waiting).toHaveBeenLastCalledWith("web", false);
});

it("stops on an error of the call itself, and silently when the connection is not lost any more", async () => {
  const { host, r } = setup();
  host.retry.mockRejectedValueOnce(new Error("unknown host"));
  r.start("web");
  await pass(PAUSES[0]);
  expect(host.stopped.mock.calls).toEqual([["web", "failed", "unknown host"]]);
  host.retry.mockResolvedValueOnce(answer("gone"));
  r.start("db");
  await pass(PAUSES[0]);
  expect(host.stopped).toHaveBeenCalledTimes(1);
  expect(r.has("db")).toBe(false);
});

describe("a server that hangs up during the login", () => {
  it("is tried only every few minutes after a while, also when the machine comes online", async () => {
    const { host, r } = setup();
    host.retry.mockResolvedValue(answer("dropped"));
    r.start("web");
    await pass(PAUSES.slice(0, DROPPED_LIMIT).reduce((a, b) => a + b));
    expect(host.retry).toHaveBeenCalledTimes(DROPPED_LIMIT);
    r.tryNow();
    await pass(DROPPED_PAUSE - 1);
    expect(host.retry).toHaveBeenCalledTimes(DROPPED_LIMIT);
    await pass(1);
    expect(host.retry).toHaveBeenCalledTimes(DROPPED_LIMIT + 1);
  });
});

describe("tryNow", () => {
  it("tries every waiting host at once and starts the pauses over", async () => {
    const { host, r } = setup();
    r.start("web");
    r.start("db");
    await pass(PAUSES[0] + PAUSES[1] + PAUSES[2]);
    host.retry.mockClear();
    r.tryNow();
    expect(host.retry.mock.calls).toEqual([["web"], ["db"]]);
    await pass(PAUSES[0]);
    expect(host.retry).toHaveBeenCalledTimes(4);
  });

  it("does not start a second attempt beside a running one", async () => {
    const { host, r } = setup();
    let release!: (a: Answer) => void;
    host.retry.mockReturnValueOnce(new Promise((res) => (release = res)));
    r.start("web");
    await pass(PAUSES[0]);
    r.tryNow();
    r.tryNow();
    expect(host.retry).toHaveBeenCalledTimes(1);
    release(answer("unreachable"));
    await pass(PAUSES[0]);
    expect(host.retry).toHaveBeenCalledTimes(2);
  });
});

describe("ending", () => {
  it("cancel drops the attempt under way and ignores its result", async () => {
    const { host, r } = setup();
    let release!: (a: Answer) => void;
    host.retry.mockReturnValueOnce(new Promise((res) => (release = res)));
    r.start("web");
    await pass(PAUSES[0]);
    r.cancel("web");
    expect(host.abort.mock.calls).toEqual([["web"]]);
    expect(host.waiting).toHaveBeenLastCalledWith("web", false);
    release(answer("ok"));
    await pass(DROPPED_PAUSE);
    expect(host.restored).not.toHaveBeenCalled();
    expect(host.retry).toHaveBeenCalledTimes(1);
  });

  it("end between attempts stops the timer and tells whether there was anything to end", async () => {
    const { host, r } = setup();
    r.start("web");
    expect(r.end("web")).toBe(true);
    expect(r.end("web")).toBe(false);
    await pass(DROPPED_PAUSE);
    expect(host.retry).not.toHaveBeenCalled();
    expect(host.abort).not.toHaveBeenCalled();
  });
});

describe("a connection that goes again", () => {
  it("goes on with longer pauses when it did not last", async () => {
    const { host, r } = setup();
    host.retry.mockResolvedValue(answer("ok"));
    r.start("web");
    await pass(PAUSES[0]);
    r.start("web");
    await pass(PAUSES[1] - 1);
    expect(host.retry).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(host.retry).toHaveBeenCalledTimes(2);
    await pass(STEADY);
    r.start("web");
    await pass(PAUSES[0]);
    expect(host.retry).toHaveBeenCalledTimes(3);
  });

  it("is noticed even before the attempt that brought it back has answered", async () => {
    const { host, r } = setup();
    let release!: (a: Answer) => void;
    host.retry.mockReturnValueOnce(new Promise((res) => (release = res)));
    r.start("web");
    await pass(PAUSES[0]);
    r.start("web");
    release(answer("ok"));
    await pass(0);
    expect(host.restored).not.toHaveBeenCalled();
    host.retry.mockResolvedValueOnce(answer("ok"));
    await pass(PAUSES[1]);
    expect(host.restored).toHaveBeenCalledTimes(1);
  });
});
