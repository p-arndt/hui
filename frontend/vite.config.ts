import path from "node:path";
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import wails from "@wailsio/runtime/plugins/vite";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WAILS_VITE_PORT) || 9245,
    strictPort: true,
    // CHANGELOG.md, which the "What's new" dialog shows, lies next to this folder.
    fs: { allow: [".."] },
  },
  plugins: [tailwindcss(), svelte(), wails("./bindings")],
  resolve: {
    alias: {
      $lib: path.resolve("./src/lib"),
      $bindings: path.resolve("./bindings"),
    },
  },
});
