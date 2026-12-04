import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { createAssetLoader } from "@/lib/render/assets";
import { FONT_FILES, loadFontSet } from "@/lib/render/fonts";
import type { RenderEnv } from "@/lib/render/render-svg";
import { emojiSvgForKey } from "@/lib/render/server";

/** Solid-color PNG placeholder standing in for remote images (tests never hit the network). */
export function placeholderPng(w = 64, h = 64, rgb: [number, number, number] = [120, 160, 220]): string {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    png.data[i * 4] = rgb[0];
    png.data[i * 4 + 1] = rgb[1];
    png.data[i * 4 + 2] = rgb[2];
    png.data[i * 4 + 3] = 255;
  }
  return `data:image/png;base64,${PNG.sync.write(png).toString("base64")}`;
}

export function offlineEnv(): RenderEnv {
  const fontsDir = join(process.cwd(), "public", "fonts");
  return {
    fonts: () =>
      loadFontSet(async (f) => {
        const b = readFileSync(join(fontsDir, f));
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
      }, FONT_FILES),
    loadAdditionalAsset: createAssetLoader({
      emojiSvg: emojiSvgForKey,
      fontSubset: async (family) => {
        const f = join(process.cwd(), "tests", "fixtures", "fonts", `${family.replace(/ /g, "-")}.ttf`);
        if (!existsSync(f)) return undefined;
        const b = readFileSync(f);
        return [b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer];
      },
    }),
    resolveImage: async (u) => (u.includes("profile_images") ? placeholderPng(64, 64, [230, 140, 90]) : placeholderPng(160, 90)),
  };
}
