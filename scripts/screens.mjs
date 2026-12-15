// Retakes the README screenshots (assets/screens/shell.png, files.png), headless.
//
// It builds hop's throwaway SSH server (tools/demoserver, from a hop checkout next to this repo
// or $HOP_DIR) and hui in Wails server mode, gives both a HOME of their own with the demo's
// invented hosts, and drives hui in headless Edge (or Chrome) through playwright-core. Nothing
// real is shown or touched: not your ~/.ssh, not your settings, not your desktop.
//
//   just screens
//   HOP_DIR=../somewhere/hop just screens
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, rmSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(repo, "frontend", "package.json"));
const { chromium } = require("playwright-core");

const hopDir = path.resolve(repo, process.env.HOP_DIR ?? "../hop");
if (!existsSync(path.join(hopDir, "tools", "demoserver"))) {
  console.error(`screens: no hop checkout with tools/demoserver at ${hopDir} (set HOP_DIR)`);
  process.exit(1);
}

const exe = process.platform === "win32" ? ".exe" : "";
const work = path.join(os.tmpdir(), "hui-screens");
const bin = path.join(work, "bin");
const home = path.join(work, "home");
const out = path.join(repo, "assets", "screens");
rmSync(work, { recursive: true, force: true });
for (const d of [bin, path.join(home, ".ssh"), path.join(work, "appdata"), path.join(work, "localappdata"), out]) {
  mkdirSync(d, { recursive: true });
}

// ---- 1. build ----
const run = (cmd, args, cwd, extra = {}) => execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...extra } });
console.log("screens: building the demo server and hui (server mode)");
run("go", ["build", "-o", path.join(bin, `demoserver${exe}`), "./tools/demoserver"], hopDir, { CGO_ENABLED: "0" });
// Stamp the release version in, so the title bar shows it instead of "dev".
const version = readFileSync(path.join(repo, "VERSION"), "utf8").trim();
const ldflags = `-X hui/internal/buildinfo.Version=${version}`;
run("go", ["build", "-tags", "server", "-ldflags", ldflags, "-o", path.join(bin, `hui-server${exe}`), "."], repo);

// ---- 2. the demo server and hui, both with the throwaway HOME ----
const PORT = "8399";
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  APPDATA: path.join(work, "appdata"),
  LOCALAPPDATA: path.join(work, "localappdata"),
  XDG_CONFIG_HOME: path.join(work, "appdata"),
  WAILS_SERVER_PORT: PORT,
};

function start(name, args, ready) {
  const p = spawn(path.join(bin, name + exe), args, { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${name} did not come up:\n${log}`)), 20_000);
    const on = (c) => {
      log += c;
      if (log.includes(ready)) {
        clearTimeout(t);
        resolve(p);
      }
    };
    p.stdout.on("data", on);
    p.stderr.on("data", on);
    p.on("exit", (code) => reject(new Error(`${name} exited ${code}:\n${log}`)));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const procs = [];
let failed = false;
try {
  const ssh = path.join(home, ".ssh");
  // The host folders and visits live in hop's config.json, which hui finds through Go's
  // os.UserConfigDir under the env above; seeding it anywhere else leaves the list flat.
  const configDir =
    process.platform === "win32"
      ? env.APPDATA
      : process.platform === "darwin"
        ? path.join(home, "Library", "Application Support")
        : env.XDG_CONFIG_HOME;
  const meta = path.join(configDir, "hop", "config.json");
  procs.push(
    await start(
      "demoserver",
      ["-addr", "127.0.0.1:2299", "-seed-db", path.join(ssh, "hop.config"), "-seed-meta", meta, "-known-hosts", path.join(ssh, "known_hosts"), "-client-key", path.join(ssh, "id_ed25519")],
      "listening on",
    ),
  );
  procs.push(await start("hui-server", [], PORT));
  await sleep(800);

  // ---- 3. drive it ----
  let browser;
  for (const channel of ["msedge", "chrome"]) {
    try {
      browser = await chromium.launch({ channel, headless: true });
      break;
    } catch {
      /* try the next one */
    }
  }
  if (!browser) throw new Error("neither Edge nor Chrome could be started");
  const page = await browser.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  const shot = async (name) => {
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    console.log(`screens: ${name}.png`);
  };
  const typeCmd = async (c) => {
    await page.keyboard.type(c, { delay: 25 });
    await page.keyboard.press("Enter");
    await sleep(500);
  };

  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForSelector("[data-host-list] [data-alias]", { timeout: 15_000 });
  await sleep(1200);

  await page.dblclick('[data-alias="prod-web-1"]');
  await page.waitForSelector("[data-tab-active] .xterm", { timeout: 15_000 });
  await sleep(1500);
  await typeCmd("uptime");
  await typeCmd("docker compose ps");
  await typeCmd("df -h");
  await page.mouse.move(800, 600); // off the host list, so no row shows its hover state
  await sleep(600);
  await shot("shell");

  await page.keyboard.press("Control+Shift+f");
  await page.waitForSelector("[data-tab-active] [role='tree'] [data-path]", { timeout: 15_000 });
  await sleep(800);
  await page.click("[data-tab-active] [data-path$='/app']");
  await sleep(700);
  await page.click("[data-tab-active] [data-path$='/docker-compose.yml']");
  await page.waitForSelector("[data-tab-active] .cm-editor", { timeout: 15_000 });
  await sleep(1000);
  await shot("files");

  if (errors.length) console.log(`screens: page errors:\n${errors.join("\n")}`);
  await browser.close();
} catch (e) {
  failed = true;
  console.error(`screens: ${e.message ?? e}`);
} finally {
  // Windows keeps the binaries locked until the processes are really gone.
  await Promise.all(
    procs.map((p) => new Promise((r) => (p.exitCode !== null ? r() : (p.once("exit", r), p.kill(), setTimeout(r, 3000))))),
  );
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    console.log(`screens: left ${work} behind`);
  }
}
process.exit(failed ? 1 : 0);
