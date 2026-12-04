// Builds the static demo (GitHub Pages) into ./out.
//   npm run build:static                      → served from /
//   POSTFRAME_BASE_PATH=/postframe npm run build:static   → served from /postframe (project pages)
// Route handlers are left out (see next.config.ts), so everything runs in the browser.
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";

const env = { ...process.env, POSTFRAME_STATIC: "1", NEXT_TELEMETRY_DISABLED: "1" };
const r = spawnSync("npx", ["next", "build"], { stdio: "inherit", env });
if (r.status !== 0) process.exit(r.status ?? 1);

const out = join(process.cwd(), "out");
if (!existsSync(join(out, "index.html"))) {
  console.error("build:static: out/index.html is missing");
  process.exit(1);
}
writeFileSync(join(out, ".nojekyll"), ""); // let GitHub Pages serve the _next folder
if (!existsSync(join(out, "404.html"))) copyFileSync(join(out, "index.html"), join(out, "404.html"));
console.log(`build:static: done → out/ (base path "${env.POSTFRAME_BASE_PATH ?? ""}")`);
