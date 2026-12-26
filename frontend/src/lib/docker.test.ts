import { describe, expect, it } from "vitest";
import type { DockerContainer, DockerPort } from "$bindings/hui/services/index";
import { canOpen, cpuText, groupContainers, groupTone, isUp, localPorts, portLabel, portUrl, sections, shownPorts, statusText, targetHost, toneOf } from "./docker";

const box = (p: Partial<DockerContainer> = {}) =>
  ({
    id: "id",
    name: "",
    image: "",
    state: "running",
    health: "",
    exitCode: 0,
    startedAt: 0,
    finishedAt: 0,
    ports: [],
    project: "",
    service: "",
    workingDir: "",
    configFiles: [],
    envFiles: [],
    ...p,
  }) as DockerContainer;

const port = (p: Partial<DockerPort> = {}) =>
  ({ hostIp: "", hostPort: 8080, containerPort: 80, protocol: "tcp", ...p }) as DockerPort;

describe("groupContainers", () => {
  const web = box({ id: "1", name: "shop-web-1", image: "nginx:1", service: "web", project: "shop", workingDir: "/srv/shop", configFiles: ["/srv/shop/compose.yml"] });
  const db = box({ id: "2", name: "shop-db-1", image: "postgres:16", service: "db", project: "shop", state: "exited", configFiles: ["/srv/shop/compose.yml"] });
  const blog = box({ id: "3", name: "blog", image: "ghost:5", project: "" });
  const api = box({ id: "4", name: "api-1", image: "node:22", service: "api", project: "alpha", configFiles: ["/opt/alpha/docker-compose.yml"] });

  it("groups by project in name order, the containers without one last", () => {
    const groups = groupContainers([blog, web, db, api], "");
    expect(groups.map((g) => g.name)).toEqual(["alpha", "shop", ""]);
    expect(groups[1].containers.map((c) => c.id)).toEqual(["2", "1"]);
    expect(groups[2].containers.map((c) => c.id)).toEqual(["3"]);
  });

  it("sorts the containers of a group by service, then name", () => {
    const z = box({ id: "z", name: "z-1", service: "a", project: "p" });
    const y = box({ id: "y", name: "y-1", service: "", project: "p" });
    const x = box({ id: "x", name: "b-1", service: "b", project: "p" });
    expect(groupContainers([x, y, z], "")[0].containers.map((c) => c.id)).toEqual(["z", "x", "y"]);
  });

  it("works out the folder, the files and the running count of a project", () => {
    const [alpha, shop, none] = groupContainers([web, db, api, blog], "");
    expect(shop).toMatchObject({ name: "shop", dir: "/srv/shop", configFiles: ["/srv/shop/compose.yml"], running: 1 });
    expect(alpha).toMatchObject({ dir: "/opt/alpha", configFiles: ["/opt/alpha/docker-compose.yml"], running: 1 });
    expect(none).toMatchObject({ dir: "", configFiles: [], running: 1 });
  });

  it("takes the folder of the first config file when there is no working directory", () => {
    const [g] = groupContainers([box({ project: "p", configFiles: ["/a/b/compose.yml"] })], "");
    expect(g.dir).toBe("/a/b");
    const [root] = groupContainers([box({ project: "p", configFiles: ["/compose.yml"] })], "");
    expect(root.dir).toBe("/");
  });

  it("filters case-insensitively over name, image, service and project", () => {
    const list = [web, db, blog, api];
    expect(groupContainers(list, "NGINX").flatMap((g) => g.containers.map((c) => c.id))).toEqual(["1"]);
    expect(groupContainers(list, "postgres").flatMap((g) => g.containers.map((c) => c.id))).toEqual(["2"]);
    expect(groupContainers(list, "api").flatMap((g) => g.containers.map((c) => c.id))).toEqual(["4"]);
    expect(groupContainers(list, "  ghost ").flatMap((g) => g.containers.map((c) => c.id))).toEqual(["3"]);
    expect(groupContainers(list, "nothing")).toEqual([]);
  });

  it("keeps every container of a project whose name matches", () => {
    const groups = groupContainers([web, db, blog, api], "SHOP");
    expect(groups.map((g) => g.name)).toEqual(["shop"]);
    expect(groups[0].containers.map((c) => c.id)).toEqual(["2", "1"]);
  });

  it("returns no groups for an empty list", () => {
    expect(groupContainers([], "")).toEqual([]);
  });
});

describe("statusText", () => {
  const now = 1_000_000;

  it("reads a running container's uptime in short units", () => {
    expect(statusText(box({ state: "running", startedAt: now - 40 }), now)).toBe("Up 40 s");
    expect(statusText(box({ state: "running", startedAt: now - 300 }), now)).toBe("Up 5 min");
    expect(statusText(box({ state: "running", startedAt: now - 3 * 3600 - 5 }), now)).toBe("Up 3 h");
    expect(statusText(box({ state: "running", startedAt: now - 3 * 86400 }), now)).toBe("Up 3 d");
  });

  it("never shows a negative time when the clocks disagree", () => {
    expect(statusText(box({ state: "running", startedAt: now + 90 }), now)).toBe("Up 0 s");
  });

  it("says how long ago a failed exit was, with its code", () => {
    expect(statusText(box({ state: "exited", exitCode: 1, finishedAt: now - 240 }), now)).toBe("Failed (1) 4 min ago");
  });

  it.each([[0, "Finished"], [137, "Stopped"], [143, "Stopped"], [2, "Failed (2)"]])("reads exit code %i", (exitCode, text) => {
    expect(statusText(box({ state: "exited", exitCode }), now)).toBe(text);
  });

  it("tells a container that ran out of memory from a stopped one", () => {
    const killed = box({ state: "exited", exitCode: 137, oomKilled: true, finishedAt: now - 120 });
    expect(statusText(killed, now)).toBe("Out of memory 2 min ago");
    expect(toneOf(killed)).toBe("bad");
    expect(sections(groupContainers([killed], ""))[0].title).toBe("Needs attention");
    // A child was killed once, and the container was stopped later.
    expect(toneOf(box({ state: "exited", exitCode: 143, oomKilled: true }))).toBe("off");
  });

  it("omits the time of an exit that never happened", () => {
    expect(statusText(box({ state: "exited", exitCode: 0, finishedAt: 0 }), now)).toBe("Finished");
  });

  it.each([
    ["paused", "Paused"],
    ["restarting", "Restarting"],
    ["created", "Created"],
    ["removing", "Removing"],
    ["dead", "Dead"],
  ])("names a %s container", (state, text) => {
    expect(statusText(box({ state }), now)).toBe(text);
  });
});

describe("isUp", () => {
  it.each([["running", true], ["restarting", true], ["paused", true], ["exited", false], ["created", false], ["dead", false]])("reads %s", (state, up) => {
    expect(isUp(box({ state }))).toBe(up);
  });

  it("lets a project be stopped whose only container keeps crashing", () => {
    expect(groupContainers([box({ project: "p", state: "restarting" })], "")[0]).toMatchObject({ running: 0, up: true });
    expect(groupContainers([box({ project: "p", state: "exited" })], "")[0].up).toBe(false);
  });
});

describe("toneOf", () => {
  it.each([
    [box({ state: "running" }), "ok"],
    [box({ state: "running", health: "healthy" }), "ok"],
    [box({ state: "running", health: "starting" }), "warn"],
    [box({ state: "running", health: "unhealthy" }), "bad"],
    [box({ state: "restarting" }), "warn"],
    [box({ state: "paused" }), "warn"],
    [box({ state: "dead" }), "bad"],
    [box({ state: "exited", exitCode: 1 }), "bad"],
    [box({ state: "exited", exitCode: 0 }), "off"],
    [box({ state: "exited", exitCode: 143 }), "off"],
    [box({ state: "created" }), "off"],
  ] as const)("gives %#", (c, tone) => {
    expect(toneOf(c)).toBe(tone);
  });
});

describe("shownPorts", () => {
  it("keeps one port per host port, so IPv4 and IPv6 bindings count once", () => {
    const c = box({
      ports: [
        port({ hostIp: "0.0.0.0", hostPort: 8080 }),
        port({ hostIp: "::", hostPort: 8080 }),
        port({ hostIp: "0.0.0.0", hostPort: 8443, containerPort: 443 }),
      ],
    });
    expect(shownPorts(c).map((p) => p.hostPort)).toEqual([8080, 8443]);
  });

  it("leaves out ports that are exposed but not published", () => {
    expect(shownPorts(box({ ports: [port({ hostPort: 0, containerPort: 5432 })] }))).toEqual([]);
  });
});

describe("portLabel", () => {
  it("shows one number when both sides are the same", () => {
    expect(portLabel(port({ hostPort: 8080, containerPort: 8080 }))).toBe(":8080");
  });

  it("shows both sides when they differ", () => {
    expect(portLabel(port({ hostPort: 443, containerPort: 443 }))).toBe(":443");
    expect(portLabel(port({ hostPort: 8443, containerPort: 443 }))).toBe(":8443 → 443");
  });

  it("says so for UDP", () => {
    expect(portLabel(port({ hostPort: 53, containerPort: 53, protocol: "udp" }))).toBe(":53 udp");
  });
});

describe("canOpen", () => {
  it("is true for TCP only", () => {
    expect(canOpen(port({ protocol: "tcp" }))).toBe(true);
    expect(canOpen(port({ protocol: "udp" }))).toBe(false);
    expect(canOpen(port({ protocol: "sctp" }))).toBe(false);
  });

  it("is false for mail and database ports, on either side", () => {
    expect(canOpen(port({ protocol: "tcp", hostPort: 465, containerPort: 465 }))).toBe(false);
    expect(canOpen(port({ protocol: "tcp", hostPort: 15432, containerPort: 5432 }))).toBe(false);
  });
});

describe("targetHost", () => {
  it("points a wildcard binding at loopback and keeps any other address", () => {
    expect(targetHost(port({ hostIp: "0.0.0.0" }))).toBe("127.0.0.1");
    expect(targetHost(port({ hostIp: "::" }))).toBe("127.0.0.1");
    expect(targetHost(port({ hostIp: "" }))).toBe("127.0.0.1");
    expect(targetHost(port({ hostIp: "10.0.0.5" }))).toBe("10.0.0.5");
  });
});

describe("localPorts", () => {
  it("starts with the same port", () => {
    expect(localPorts(8080)).toEqual([8080, 8081, 8082, 8083, 8084, 8085, 8086, 8087, 8088, 8089]);
  });

  it("moves a privileged port 8000 up", () => {
    expect(localPorts(443)[0]).toBe(8443);
    expect(localPorts(80)[0]).toBe(8080);
  });

  it("gives at most 10 candidates and none above 65535", () => {
    expect(localPorts(65530)).toEqual([65530, 65531, 65532, 65533, 65534, 65535]);
    expect(localPorts(5432)).toHaveLength(10);
  });
});

describe("portUrl", () => {
  it("points at loopback on the local port", () => {
    expect(portUrl(port({ hostPort: 8080 }), 8080)).toBe("http://127.0.0.1:8080");
  });

  it("uses https for 443 and 8443 on either side", () => {
    expect(portUrl(port({ hostPort: 443, containerPort: 8080 }), 8443)).toBe("https://127.0.0.1:8443");
    expect(portUrl(port({ hostPort: 9000, containerPort: 8443 }), 9001)).toBe("https://127.0.0.1:9001");
  });

  it("leaves out the port when it is the scheme's default", () => {
    expect(portUrl(port({ hostPort: 443 }), 443)).toBe("https://127.0.0.1");
  });
});

describe("sections", () => {
  const list = [
    box({ id: "1", project: "fine", health: "starting" }),
    box({ id: "2", project: "off", state: "exited" }),
    box({ id: "3", project: "broken" }),
    box({ id: "4", project: "broken", state: "exited", exitCode: 1 }),
    box({ id: "5", project: "job" }),
    box({ id: "6", project: "job", state: "exited" }),
  ];

  it("puts what needs a look first; a finished one-off container is no trouble", () => {
    expect(sections(groupContainers(list, "")).map((s) => [s.title, s.groups.map((g) => g.name)])).toEqual([
      ["Needs attention", ["broken"]],
      ["Running", ["fine", "job"]],
      ["Stopped", ["off"]],
    ]);
  });

  it("leaves out empty sections and takes the worst container as the project's tone", () => {
    const groups = groupContainers(list.slice(0, 1), "");
    expect(sections(groups).map((s) => s.title)).toEqual(["Running"]);
    expect(groupTone(groups[0])).toBe("warn");
  });
});

describe("cpuText", () => {
  it("keeps a decimal for small loads only", () => {
    expect([0, 0.34, 9.96, 12.4].map(cpuText)).toEqual(["0.0 %", "0.3 %", "10 %", "12 %"]);
  });
});
