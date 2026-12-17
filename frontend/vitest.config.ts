import path from "node:path";
import { defineConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// Unit tests for the plain TypeScript and .svelte.ts modules. Separate from vite.config.ts,
// so the Wails and Tailwind plugins stay out of the test run.
export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: {
      $lib: path.resolve("./src/lib"),
      $bindings: path.resolve("./bindings"),
    },
    conditions: ["browser"],
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
