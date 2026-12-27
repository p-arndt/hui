import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const REPO = "p-arndt/hui";
const RELEASES = `https://github.com/${REPO}/releases/latest`;
const FILES = { windows: "windows_amd64.zip", macos: "darwin_arm64.tar.gz", linux: "linux_amd64.tar.gz" };

/**
 * What the pages write as {{name}}, besides the shared parts in src/*.html: the newest published release, so the buttons link straight to its
 * files. CI has to find it; anywhere else the buttons fall back to the release page.
 */
async function release() {
  const words = { version: "" };
  try {
    const token = process.env.GITHUB_TOKEN;
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { "User-Agent": "website-build", ...(token && { Authorization: `Bearer ${token}` }) },
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const { tag_name, assets } = await res.json();
    words.version = tag_name.replace(/^v/, "");
    for (const [os, end] of Object.entries(FILES)) {
      const file = assets.find((a) => a.name.endsWith(end));
      if (!file) throw new Error(`${tag_name} has no ${end}`);
      words[`${os}.url`] = file.browser_download_url;
      words[`${os}.size`] = `${(file.size / 1e6).toFixed(1)} MB`;
    }
    return words;
  } catch (e) {
    if (process.env.CI) throw e;
    console.warn(`website: no release data (${e.message}); the buttons link to the release page`);
    return { version: "", ...Object.fromEntries(Object.keys(FILES).flatMap((os) => [[`${os}.url`, RELEASES], [`${os}.size`, ""]])) };
  }
}

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const inline = (s) =>
  escapeHtml(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');

/**
 * ../CHANGELOG.md as HTML. It knows only what stamp writes there: versions, groups and one-line
 * entries. Anything else fails the build, so that no change goes missing on the page unnoticed.
 */
function changelog() {
  const [, ...releases] = readFileSync("../CHANGELOG.md", "utf8").split(/^## /m);
  if (!releases.length) throw new Error("CHANGELOG.md has no versions");
  const toc = new Map();
  const html = releases.map((release) => {
    const [title, ...lines] = release.trim().split(/\r?\n/);
    const [, version, date] = title.match(/^(\d+\.\d+\.\S+) - (\d{4}-\d\d-\d\d)$/) ?? [];
    if (!version) throw new Error(`CHANGELOG.md: cannot read the version "${title}"`);
    const id = `v${version.replaceAll(".", "-")}`;
    const minor = version.split(".", 2).join(".");
    if (!toc.has(minor)) toc.set(minor, id);
    const day = new Date(date).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
    let open = false;
    const body = lines.filter((line) => line.trim()).map((line) => {
      const [, group, entry] = line.match(/^(?:### (.+)|- (.+))$/) ?? [];
      if (group) {
        const end = open ? "</ul>" : "";
        open = true;
        return `${end}<h3>${inline(group)}</h3><ul>`;
      }
      if (!entry || !open) throw new Error(`CHANGELOG.md, ${version}: cannot read "${line}"`);
      return `<li>${inline(entry)}</li>`;
    });
    return `<section class="topic release" id="${id}"><h2>${version}</h2><time datetime="${date}">${day}</time>${body.join("")}${open ? "</ul>" : ""}</section>`;
  });
  return {
    "changelog.toc": [...toc].map(([minor, id]) => `<a href="#${id}">${minor}</a>`).join(""),
    "changelog.releases": html.join("\n"),
  };
}

/** Pictures the repo already has, served under fixed names. */
const PICTURES = { "og.png": "../assets/social-preview.png", "icon.png": "../assets/icon.png" };

function pages(words) {
  return {
    name: "pages",
    transformIndexHtml: {
      order: "pre",
      handler(html, { path }) {
        const parts = Object.fromEntries(["head", "top", "scene", "foot"].map((p) => [p, readFileSync(`src/${p}.html`, "utf8").trim()]));
        const all = { ...words, ...parts };
        return html
          .replace(/\{\{([\w.]+)\}\}/g, (_, name) => {
            if (!(name in all)) throw new Error(`${path} asks for an unknown {{${name}}}`);
            return all[name];
          })
          .replace(`<a href=".${path}">`, `<a href=".${path}" aria-current="page">`);
      },
    },
    generateBundle() {
      for (const [fileName, from] of Object.entries(PICTURES))
        this.emitFile({ type: "asset", fileName, source: readFileSync(from) });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const from = PICTURES[req.url?.slice(1) ?? ""];
        if (from) res.end(readFileSync(from));
        else next();
      });
    },
  };
}

export default defineConfig(async () => ({
  // Relative, so the site works under /hui/ on GitHub Pages and at the root of a domain alike.
  base: "./",
  plugins: [pages({ ...(await release()), ...changelog() })],
  build: { rolldownOptions: { input: ["index", "features", "guide", "keys", "changelog", "download"].map((p) => `${p}.html`) } },
}));
