/** Render environment for the browser (main thread or worker). */
import type { Font } from "satori";
import { asset, api, IS_STATIC } from "@/lib/runtime";
import { createAssetLoader, fontsourceSubset, iconifySvg } from "./assets";
import { FONT_FILES, MONO_EMOJI_FONT, loadFontSet } from "./fonts";
import type { RenderEnv } from "./render-svg";
import { isAllowedMediaUrlClient } from "./media-hosts";

let fonts: Promise<Font[]> | undefined;

let charsMap: Promise<Record<string, string> | undefined> | undefined;
async function staticEmoji(key: string): Promise<string | undefined> {
  // Static demo: map code points to Noto names, then ask the public Iconify API for the SVG.
  charsMap ??= fetch("https://cdn.jsdelivr.net/npm/@iconify-json/noto@1.2.10/chars.json")
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : undefined))
    .catch(() => undefined);
  const chars = await charsMap;
  const name = chars?.[key] ?? chars?.[key.replace(/-200d/g, "")];
  if (!name) return undefined;
  const r = await fetch(`https://api.iconify.design/noto.json?icons=${encodeURIComponent(name)}`);
  if (!r.ok) return undefined;
  const j = (await r.json()) as { icons?: Record<string, { body: string; width?: number; height?: number }>; width?: number; height?: number };
  const icon = j.icons?.[name];
  return icon ? iconifySvg(icon.body, icon.width ?? j.width ?? 128, icon.height ?? j.height ?? 128) : undefined;
}

async function serverEmoji(key: string): Promise<string | undefined> {
  const r = await fetch(api(`/api/emoji/${key}`));
  return r.ok ? r.text() : undefined;
}

async function blobToDataUri(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/png"};base64,${btoa(bin)}`;
}

/** Mirrors the server: max 1600px, PNG when transparent else JPEG q0.88. */
async function normalizeImage(blob: Blob): Promise<string> {
  if (blob.type.includes("svg")) return blobToDataUri(blob);
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const alpha = blob.type.includes("png") || blob.type.includes("webp") || blob.type.includes("gif");
  const out = await canvas.convertToBlob(alpha ? { type: "image/png" } : { type: "image/jpeg", quality: 0.88 });
  return blobToDataUri(out);
}

export async function fetchImageForRender(url: string): Promise<string | undefined> {
  let target = url;
  if (!IS_STATIC) target = isAllowedMediaUrlClient(url) ? api(`/api/media?url=${encodeURIComponent(url)}`) : api(`/api/image?url=${encodeURIComponent(url)}`);
  const r = await fetch(target);
  if (!r.ok) return undefined;
  return normalizeImage(await r.blob());
}

export function browserEnv(): RenderEnv {
  return {
    fonts: () => {
      fonts ??= loadFontSet(
        async (f) => {
          const r = await fetch(asset(`/fonts/${f}`));
          if (!r.ok) throw new Error(`Font ${f} failed to load`);
          return r.arrayBuffer();
        },
        IS_STATIC ? [...FONT_FILES, MONO_EMOJI_FONT] : FONT_FILES,
      );
      return fonts;
    },
    loadAdditionalAsset: createAssetLoader({
      emojiSvg: IS_STATIC ? staticEmoji : serverEmoji,
      fontSubset: (family, text) => fontsourceSubset(fetch, family, text),
    }),
    resolveImage: fetchImageForRender,
  };
}
