import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const app = path.resolve("../frontend/src");
const REPO = "p-arndt/hui";

/** Each backdrop's hues, [accent, neutrals], read from the app's own stylesheet. */
function hues(): Record<string, [number, number]> {
  const css = readFileSync(path.join(app, "app.css"), "utf8");
  const rule = /\[data-background='(\w+)'\] \{\s*--accent-h: (\d+);\s*--art-h: (\d+);/g;
  return Object.fromEntries([...css.matchAll(rule)].map((m) => [m[1], [Number(m[2]), Number(m[3])]]));
}

/**
 * The newest published release, so the download buttons link straight to its files. CI has to find it;
 * anywhere else the buttons fall back to the release page.
 */
async function release() {
  try {
    const token = process.env.GITHUB_TOKEN;
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { "User-Agent": "website-build", ...(token && { Authorization: `Bearer ${token}` }) },
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const { tag_name, assets } = await res.json();
    const files = Object.fromEntries(
      ["windows_amd64.zip", "darwin_arm64.tar.gz", "linux_amd64.tar.gz"].map((end) => {
        const a = assets.find((x: { name: string }) => x.name.endsWith(end));
        if (!a) throw new Error(`${tag_name} has no ${end}`);
        return [end.split("_")[0], { url: a.browser_download_url, size: a.size }];
      }),
    );
    return { version: tag_name.replace(/^v/, ""), files };
  } catch (e) {
    if (process.env.CI) throw e;
    console.warn(`website: no release data (${(e as Error).message}); the buttons link to the release page`);
    return null;
  }
}

/** Pictures the repo already has, served under fixed names. */
const pictures: Record<string, string> = {
  "og.png": "../assets/social-preview.png",
  "icon.png": "../assets/icon.png",
};
const pictureFiles: Plugin = {
  name: "repo-pictures",
  generateBundle(options) {
    if (options.dir?.endsWith(".ssr")) return;
    for (const [fileName, from] of Object.entries(pictures))
      this.emitFile({ type: "asset", fileName, source: readFileSync(from) });
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const from = pictures[req.url?.slice(1) ?? ""];
      if (from) res.end(readFileSync(from));
      else next();
    });
  },
};

export default defineConfig(async () => ({
  // Relative, so the site works under /hui/ on GitHub Pages and at the root of a domain alike.
  base: "./",
  plugins: [svelte(), pictureFiles],
  define: {
    __HUES__: JSON.stringify(hues()),
    __RELEASE__: JSON.stringify(await release()),
  },
  resolve: {
    alias: { $lib: path.join(app, "lib") },
    // The arts lie in the app's folder but have to run on this project's Svelte.
    dedupe: ["svelte"],
  },
  ssr: { noExternal: true as const },
  server: { fs: { allow: [".."] } },
}));
