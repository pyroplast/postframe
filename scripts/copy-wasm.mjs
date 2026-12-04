// Copies browser-only assets into public/ (git-ignored, recreated on install):
// - the resvg WebAssembly module used by the in-browser renderer
// - the ffmpeg.wasm ESM wrapper, loaded at runtime (bundlers can't handle its worker URL)
import { copyFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
const root = process.cwd();
mkdirSync(join(root, "public", "wasm"), { recursive: true });
const files = [["node_modules/@resvg/resvg-wasm/index_bg.wasm", "public/wasm/resvg.wasm"]];
for (const [from, to] of files) {
  if (existsSync(join(root, from))) copyFileSync(join(root, from), join(root, to));
}
const ff = join(root, "node_modules/@ffmpeg/ffmpeg/dist/esm");
if (existsSync(ff)) {
  const out = join(root, "public", "vendor", "ffmpeg");
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(ff)) if (f.endsWith(".js")) copyFileSync(join(ff, f), join(out, f));
}
console.log("postframe: browser assets copied");
