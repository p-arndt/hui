import { describe, expect, it } from "vitest";
import { folderJump, folderJumpFor, jumpHostName, jumpProblem } from "./jump";

describe("jumpHostName", () => {
  it("returns a bare host unchanged", () => {
    expect(jumpHostName("bastion")).toBe("bastion");
  });

  it("drops the user and the port", () => {
    expect(jumpHostName("patrick@bastion.example.com:2222")).toBe("bastion.example.com");
    expect(jumpHostName("bastion:22")).toBe("bastion");
  });

  it("returns the first hop of a chain", () => {
    expect(jumpHostName("first, second")).toBe("first");
    expect(jumpHostName("a@first:22,b@second")).toBe("first");
  });

  it("unwraps bracketed IPv6 with and without a port", () => {
    expect(jumpHostName("[::1]")).toBe("::1");
    expect(jumpHostName("u@[2001:db8::1]:2222")).toBe("2001:db8::1");
  });

  it("keeps a bare IPv6 address whole, since its colons are not a port", () => {
    expect(jumpHostName("::1")).toBe("::1");
    expect(jumpHostName("fe80::1")).toBe("fe80::1");
  });

  it("trims surrounding whitespace", () => {
    expect(jumpHostName("  bastion  ")).toBe("bastion");
  });

  it("is empty for an empty value", () => {
    expect(jumpHostName("")).toBe("");
  });
});

describe("folderJumpFor", () => {
  const jumps = { prod: "bastion", dev: "dev-jump:2222" };

  it("returns the folder's jump host for a host in that folder", () => {
    expect(folderJumpFor(jumps, "prod", "db1", "10.0.0.5")).toBe("bastion");
  });

  it("returns the raw jump value, port and user included", () => {
    expect(folderJumpFor(jumps, "dev", "web", "10.0.0.6")).toBe("dev-jump:2222");
  });

  it("is empty for a folder without a jump host", () => {
    expect(folderJumpFor(jumps, "other", "db1", "10.0.0.5")).toBe("");
    expect(folderJumpFor(jumps, "", "db1", "10.0.0.5")).toBe("");
    expect(folderJumpFor(jumps, "   ", "db1", "10.0.0.5")).toBe("");
  });

  it("trims the folder name before the lookup", () => {
    expect(folderJumpFor(jumps, "  prod ", "db1", "10.0.0.5")).toBe("bastion");
  });

  it("is empty when the host is the jump host itself, by alias or by host name", () => {
    expect(folderJumpFor(jumps, "prod", "bastion", "1.2.3.4")).toBe("");
    expect(folderJumpFor(jumps, "dev", "x", "dev-jump")).toBe("");
  });

  it("compares the jump host name case-insensitively and ignores surrounding spaces", () => {
    expect(folderJumpFor({ prod: "Bastion" }, "prod", " BASTION ", "1.2.3.4")).toBe("");
    expect(folderJumpFor({ prod: "Bastion" }, "prod", "db", "bastion")).toBe("");
  });

  it("does not treat an inherited key such as constructor as a jump host", () => {
    // Real bug candidate: a plain-object lookup finds Object.prototype members.
    expect(folderJumpFor({}, "constructor", "db1", "10.0.0.5")).toBe("");
    expect(folderJumpFor({}, "toString", "db1", "10.0.0.5")).toBe("");
  });
});

describe("jumpProblem", () => {
  it("accepts blank and none, which clear the jump host", () => {
    expect(jumpProblem("")).toBe("");
    expect(jumpProblem("   ")).toBe("");
    expect(jumpProblem("none")).toBe("");
    expect(jumpProblem("NONE")).toBe("");
  });

  it("accepts host, user@host and host:port forms", () => {
    expect(jumpProblem("bastion")).toBe("");
    expect(jumpProblem("bastion.example.com")).toBe("");
    expect(jumpProblem("patrick@bastion")).toBe("");
    expect(jumpProblem("bastion:2222")).toBe("");
    expect(jumpProblem("patrick@bastion.example.com:22")).toBe("");
  });

  it("accepts a bracketed IPv6 address", () => {
    expect(jumpProblem("[2001:db8::1]")).toBe("");
    expect(jumpProblem("u@[::1]:22")).toBe("");
  });

  it("rejects a chain", () => {
    expect(jumpProblem("a,b")).toBe("One jump host, not a chain");
  });

  it("rejects anything ssh could read as an option, quote, comment or extra token", () => {
    const msg = "Use host, user@host or host:port";
    expect(jumpProblem("-oProxyCommand=evil")).toBe(msg);
    expect(jumpProblem("host;rm")).toBe(msg);
    expect(jumpProblem("host#comment")).toBe(msg);
    expect(jumpProblem('"host"')).toBe(msg);
    expect(jumpProblem("bad host")).toBe(msg);
    expect(jumpProblem("a@b@c")).toBe(msg);
  });

  it("rejects an out-of-shape port", () => {
    expect(jumpProblem("host:123456")).toBe("Use host, user@host or host:port");
    expect(jumpProblem("host:")).toBe("Use host, user@host or host:port");
  });

  it("trims before validating", () => {
    expect(jumpProblem("  bastion  ")).toBe("");
    expect(jumpProblem("  NONE  ")).toBe("");
  });
});

describe("folderJump", () => {
  it("returns a folder's own jump host, by trimmed name", () => {
    expect(folderJump({ work: "bastion" }, " work ")).toBe("bastion");
    expect(folderJump({ work: "bastion" }, "home")).toBe("");
    expect(folderJump({ work: "bastion" }, "  ")).toBe("");
  });

  it("ignores Object.prototype names", () => {
    for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(folderJump({}, name)).toBe("");
    }
  });
});
