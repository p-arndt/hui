// Retakes the website's pictures of hui (website/src/looks) and copies its backdrops as SVG
// (website/src/art), so the start page can wear all of them.
//
// Like screens.mjs it runs hui in server mode against hop's demo server, with a throwaway HOME:
// the hosts are invented, and neither your ~/.ssh nor your settings are read.
//
//   just site-screens
//   just site-screens lighthouse koi     (only these backdrops)
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontend = path.join(repo, "frontend");
const site = path.join(repo, "website", "src");
const require = createRequire(path.join(frontend, "package.json"));
const { chromium } = require("playwright-core");
const load = (name) => import(pathToFileURL(require.resolve(name)));

const hopDir = path.resolve(repo, process.env.HOP_DIR ?? "../hop");
if (!existsSync(path.join(hopDir, "tools", "demoserver"))) {
  console.error(`site-screens: no hop checkout with tools/demoserver at ${hopDir} (set HOP_DIR)`);
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const work = mkdtempSync(path.join(os.tmpdir(), "hui-site-"));
const home = path.join(work, "home");
const config =
  process.platform === "win32"
    ? path.join(work, "config")
    : process.platform === "darwin"
      ? path.join(home, "Library", "Application Support")
      : path.join(work, "config");
for (const d of [path.join(home, ".ssh"), path.join(config, "hui"), path.join(site, "art"), path.join(site, "looks")]) mkdirSync(d, { recursive: true });

const procs = [];
let browser;
let vite;
let failed = false;
try {
  // ---- 1. the backdrops, from the app's own components ----
  const { createServer } = await load("vite");
  const { svelte } = await load("@sveltejs/vite-plugin-svelte");
  vite = await createServer({
    configFile: false,
    root: frontend,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [svelte({ configFile: false })],
    resolve: { alias: { $lib: path.join(frontend, "src", "lib") } },
  });
  const { render } = await vite.ssrLoadModule("svelte/server");
  const { default: ArtSvg } = await vite.ssrLoadModule("/src/lib/components/art/ArtSvg.svelte");
  const { backgrounds } = await vite.ssrLoadModule("/src/lib/appearance.ts");
  const only = process.argv.slice(2);
  const arts = backgrounds.filter((b) => b !== "none" && b !== "custom" && (!only.length || only.includes(b)));
  for (const variant of arts)
    for (const theme of ["dark", "light"]) {
      const { body } = render(ArtSvg, { props: { variant, dark: theme === "dark" } });
      const svg = body.replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+</g, "><").trim();
      writeFileSync(path.join(site, "art", `${variant}-${theme}.svg`), svg + "\n");
    }
  console.log(`site-screens: ${arts.length} backdrops`);

  // ---- 2. the demo server and hui ----
  const exe = process.platform === "win32" ? ".exe" : "";
  const run = (args, cwd, extra = {}) => execFileSync("go", args, { cwd, stdio: "inherit", env: { ...process.env, ...extra } });
  run(["build", "-o", path.join(work, `demoserver${exe}`), "./tools/demoserver"], hopDir, { CGO_ENABLED: "0" });
  run(["build", "-tags", "server", "-o", path.join(work, `hui${exe}`), "."], repo);

  const PORT = "8398";
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: config, LOCALAPPDATA: path.join(work, "local"), XDG_CONFIG_HOME: config, WAILS_SERVER_PORT: PORT };
  const start = (name, args, ready) =>
    new Promise((resolve, reject) => {
      const p = spawn(path.join(work, name + exe), args, { env, stdio: ["ignore", "pipe", "pipe"] });
      procs.push(p);
      let out = "";
      const timer = setTimeout(() => reject(new Error(`${name} did not come up:\n${out}`)), 20_000);
      const on = (c) => {
        out += c;
        if (!out.includes(ready)) return;
        clearTimeout(timer);
        resolve();
      };
      p.stdout.on("data", on);
      p.stderr.on("data", on);
      p.on("exit", (code) => reject(new Error(`${name} exited ${code}:\n${out}`)));
    });
  const settings = (background, theme) =>
    writeFileSync(
      path.join(config, "hui", "settings.json"),
      JSON.stringify({ background, theme, seasonal: "off", showWhatsNew: false, cursorBlink: false, terminalStyle: "glass", glassTransparency: 35 }),
    );
  settings(arts[0], "dark");
  const ssh = path.join(home, ".ssh");
  await start(
    "demoserver",
    ["-addr", "127.0.0.1:2298", "-seed-db", path.join(ssh, "hop.config"), "-seed-meta", path.join(config, "hop", "config.json"), "-known-hosts", path.join(ssh, "known_hosts"), "-client-key", path.join(ssh, "id_ed25519")],
    "listening on",
  );
  await start("hui", [], PORT);
  await sleep(800);

  // ---- 3. one window, dressed in every backdrop ----
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome" });
  const type = async (command) => {
    await page.keyboard.type(command, { delay: 15 });
    await page.keyboard.press("Enter");
    await sleep(350);
  };
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForSelector("[data-host-list] [data-alias]");
  await sleep(1000);
  // On the name: the middle of the row is the button for its tunnels.
  await page.dblclick('[data-alias="prod-web-1"]', { position: { x: 60, y: 14 } });
  await page.waitForSelector("[data-tab-active] .xterm");
  await sleep(1200);
  await type("clear");
  await type("docker compose ps");
  await type("./deploy.sh 1.8.3");
  await page.keyboard.press("Control+Shift+e");
  await page.waitForSelector("[role='tree'] [data-path]");
  await sleep(600);
  await page.click("[data-path$='/deploy.sh']");
  await page.waitForSelector(".cm-editor");
  await sleep(800);
  // The shell goes below the editor.
  await page.keyboard.press("Control+Tab");
  await sleep(500);
  await page.keyboard.press("Control+Shift+Backslash");
  await sleep(900);
  await page.mouse.move(700, 795);

  for (const variant of arts)
    for (const theme of ["dark", "light"]) {
      settings(variant, theme);
      await page.waitForFunction((t) => document.documentElement.classList.contains("dark") === (t === "dark"), theme);
      await sleep(1100);
      // The demo servers all live on this machine; the picture shows the names they stand for.
      await page.evaluate(() => {
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (/@localhost:\d+$/.test(walk.currentNode.data.trim())) walk.currentNode.data = walk.currentNode.data.replace(/localhost:\d+/, "10.0.4.7");
      });
      const png = (await page.screenshot()).toString("base64");
      const webp = await page.evaluate(async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        canvas.getContext("2d").drawImage(image, 0, 0);
        const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
        return btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join(""));
      }, png);
      writeFileSync(path.join(site, "looks", `${variant}-${theme}.webp`), Buffer.from(webp, "base64"));
      console.log(`site-screens: ${variant}-${theme}`);
    }
} catch (e) {
  failed = true;
  console.error(`site-screens: ${e.stack ?? e}`);} finally {
  await browser?.close();
  await vite?.close();
  for (const p of procs) p.kill();
  await sleep(300);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
