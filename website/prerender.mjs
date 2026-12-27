// Puts the rendered page into dist/index.html, so it is readable before (and without) its script.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { page } from "./.ssr/server.js";

const file = "dist/index.html";
const html = readFileSync(file, "utf8");
if (!html.includes("<!--app-->")) throw new Error("dist/index.html has no <!--app--> to fill");
writeFileSync(file, html.replace("<!--app-->", () => page().body));
rmSync(".ssr", { recursive: true });
