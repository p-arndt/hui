import { describe, expect, it } from "vitest";
import { addressOf, asStatus, STATUS_BADGE, STATUS_TEXT, type Status } from "./status";

type Addr = Parameters<typeof addressOf>[0];

describe("asStatus", () => {
  it.each(["idle", "connecting", "connected", "lost", "reconnecting"] as const)("keeps the known status %s", (s) => {
    expect(asStatus(s)).toBe(s);
  });

  it("falls back to idle for unknown, empty or missing input", () => {
    expect(asStatus(undefined)).toBe("idle");
    expect(asStatus("")).toBe("idle");
    expect(asStatus("bogus")).toBe("idle");
  });

  it("is case-sensitive, so a wrongly cased status is idle", () => {
    expect(asStatus("CONNECTED")).toBe("idle");
    expect(asStatus("Lost")).toBe("idle");
  });

  it("does not treat a near-match with whitespace as a status", () => {
    expect(asStatus(" connected")).toBe("idle");
    expect(asStatus("connected ")).toBe("idle");
  });
});

describe("status maps", () => {
  const all: Status[] = ["idle", "connecting", "connected", "lost", "reconnecting"];

  it("has a text colour for every status", () => {
    expect(Object.keys(STATUS_TEXT).sort()).toEqual([...all].sort());
  });

  it("has a badge variant for every status", () => {
    expect(Object.keys(STATUS_BADGE).sort()).toEqual([...all].sort());
  });

  it("maps each status to its colour class", () => {
    expect(STATUS_TEXT).toEqual({
      idle: "text-muted-foreground",
      connecting: "text-warn animate-pulse",
      connected: "text-ok",
      lost: "text-bad",
      reconnecting: "text-warn animate-pulse",
    });
  });

  it("maps each status to its badge variant", () => {
    expect(STATUS_BADGE).toEqual({
      idle: "default",
      connecting: "signal",
      connected: "ok",
      lost: "bad",
      reconnecting: "signal",
    });
  });
});

describe("addressOf", () => {
  const host: Addr = { alias: "prod", user: "deploy", hostName: "example.com", port: 2222 };

  it("writes user@host:port", () => {
    expect(addressOf(host)).toBe("deploy@example.com:2222");
  });

  it("leaves out the port when it is the SSH default 22", () => {
    expect(addressOf({ ...host, port: 22 })).toBe("deploy@example.com");
  });

  it("leaves out the port when it is missing or zero", () => {
    expect(addressOf({ ...host, port: 0 })).toBe("deploy@example.com");
    expect(addressOf({ ...host, port: undefined as unknown as number })).toBe("deploy@example.com");
  });

  it("leaves out the port when withPort is false", () => {
    expect(addressOf(host, false)).toBe("deploy@example.com");
  });

  it("leaves out the user part when there is no user", () => {
    expect(addressOf({ ...host, user: "" })).toBe("example.com:2222");
  });

  it("falls back to the alias when there is no host name", () => {
    expect(addressOf({ ...host, hostName: "" })).toBe("deploy@prod:2222");
  });

  it("gives the bare host name when there is only a host name", () => {
    expect(addressOf({ alias: "x", user: "", hostName: "10.0.0.1", port: 22 })).toBe("10.0.0.1");
  });
});
