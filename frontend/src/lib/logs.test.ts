import { describe, expect, it } from "vitest";
import { inOrder, LogReader, readLine } from "./logs";

const parts = (text: string) => readLine(text).spans.filter((s) => s.part).map((s) => [s.part, s.text]);

describe("readLine", () => {
  it.each([
    '15:49:33.293 INFO  [worker-17] i.k.server.Application - 200 OK: GET - /v1/me/inbox in 7ms',
    'time="2026-12-26T21:10:51Z" level=warning msg="a \\"b\\" c" n=3',
    '1.2.3.4 - - [26/Dec/2026:20:19:21 +0000] "GET /x?a=b HTTP/1.1" 502 12 "-" "curl/8"',
    '{"level":"error","msg":"no \\"x\\"","n":1}',
    '" unbalanced [ =',
    "",
  ])("keeps every character of %s", (text) => {
    expect(readLine(text).spans.map((s) => s.text).join("")).toBe(text);
  });

  it("reads a server's request line", () => {
    const text = "15:49:33.293 INFO  [worker-17] i.k.Application - 404 Not Found: GET - /.env in 7ms";
    expect(readLine(text).level).toBe("info");
    expect(parts(text)).toEqual([
      ["time", "15:49:33.293"],
      ["level", "INFO"],
      ["dim", "[worker-17]"],
      ["warn", "404"],
      ["method", "GET"],
      ["dim", "7ms"],
    ]);
  });

  it("does not take a part of something longer for a token", () => {
    expect(parts("GET /x?a=b v1.12:00:00 host:502 x-y=1 /p=2")).toEqual([["method", "GET"], ["key", "x-y"]]);
  });

  it("reads key=value lines", () => {
    expect(parts('level=error msg="failed to load" path=/etc/x')).toEqual([
      ["key", "level"],
      ["level", "error"],
      ["key", "msg"],
      ["string", '"failed to load"'],
      ["key", "path"],
    ]);
  });

  it("reads JSON lines past the quoted level", () => {
    expect(parts('{"level":"warn","msg":"slow","n":1}')).toEqual([
      ["key", '"level"'],
      ["level", "warn"],
      ["key", '"msg"'],
      ["string", '"slow"'],
      ["key", '"n"'],
    ]);
  });

  it("reads an access log, request in quotes and all", () => {
    expect(parts('1.2.3.4 - - [26/Dec/2026:20:19:21 +0000] "GET /x HTTP/1.1" 502 157')).toEqual([
      ["time", "[26/Dec/2026:20:19:21 +0000]"],
      ["method", "GET"],
      ["bad", "502"],
    ]);
  });

  it.each([
    ["2026-12-26 20:19:21 UTC [1] LOG:  checkpoint starting", "info"],
    ['{"level":"warn","msg":"x"}', "warn"],
    ["2026/12/26 20:19:21 [error] 7#7: *1 open() failed", "error"],
    ["DEBUG x", "debug"],
    ["FATAL: no pg_hba.conf entry", "error"],
    ["there was an error in the message", undefined],
    ["listening on port 200", undefined],
  ])("finds the level of %s", (text, level) => {
    expect(readLine(text).level).toBe(level);
  });

  it("colours no number of a line that is no request", () => {
    expect(parts("listening on port 200")).toEqual([]);
  });
});

describe("LogReader", () => {
  it("joins chunks into lines and drops escapes and carriage returns", () => {
    const r = new LogReader();
    expect(r.push("\x1b[32mhel")).toEqual([]);
    expect(r.push("lo\x1b[0m\r\n10%\r90%\r\nrest").map((l) => l.text)).toEqual(["hello", "90%"]);
    expect(r.end().map((l) => l.text)).toEqual(["rest"]);
    expect(r.end()).toEqual([]);
  });

  it("gives a stack trace the level of its error, and only that", () => {
    const r = new LogReader();
    const lines = r.push("ERROR boom\njava.lang.IllegalStateException: x\n\tat a.b(C.kt:1)\nCaused by: x\nfine\n  indented\n");
    expect(lines.map((l) => l.level)).toEqual(["error", "error", "error", "error", undefined, undefined]);
    expect(new Set(lines.map((l) => l.id)).size).toBe(6);
  });
});

describe("the logs of a whole project", () => {
  const read = (s: string) => new LogReader(true).push(s);

  it("takes service and time off each line", () => {
    const [a, b, c] = read("web-1  | 2026-12-26T21:14:02.100000000Z hello | world\nmy-db-12 | 2026-12-26T21:14:02.2Z \nno prefix\n");
    expect(a).toMatchObject({ source: "web", at: "2026-12-26T21:14:02.100000000Z", text: "hello | world" });
    expect(b).toMatchObject({ source: "my-db", text: "" });
    expect(c).toMatchObject({ source: undefined, text: "no prefix" });
  });

  it("keeps what compose says itself where it came", () => {
    const lines = read(
      ["web-1 | 2026-01-01T00:00:01.0Z one", "web-1 | 2026-01-01T00:00:03.0Z three", "web-1 exited with code 1", "db-1 | 2026-01-01T00:00:02.0Z two", "db-1 | 2026-01-01T00:00:04.0Z four", ""].join("\n"),
    );
    expect(inOrder(lines).map((l) => l.text)).toEqual(["one", "two", "three", "web-1 exited with code 1", "four"]);
  });

  it("sorts by time and keeps a trace with its own container's error", () => {
    const lines = read(
      [
        "web-1 | 2026-01-01T00:00:01.0Z ERROR boom",
        "web-1 | 2026-01-01T00:00:03.0Z   at x",
        "db-1  | 2026-01-01T00:00:02.0Z   fine",
        "",
      ].join("\n"),
    );
    expect(inOrder(lines).map((l) => [l.source, l.level])).toEqual([["web", "error"], ["db", undefined], ["web", "error"]]);
  });
});
