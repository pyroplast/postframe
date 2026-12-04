// Copies WebAssembly assets into public/ so the browser renderer can load them.
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
const root = process.cwd();
mkdirSync(join(root, "public", "wasm"), { recursive: true });
const files = [["node_modules/@resvg/resvg-wasm/index_bg.wasm", "public/wasm/resvg.wasm"]];
for (const [from, to] of files) {
  if (existsSync(join(root, from))) copyFileSync(join(root, from), join(root, to));
}
console.log("postframe: wasm assets copied");
