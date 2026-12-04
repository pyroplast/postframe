import "server-only";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import type { Font } from "satori";
import type { Post } from "@/lib/post/types";
import { fetchImageSafely } from "@/lib/server/safe-fetch";
import { createAssetLoader, fontsourceSubset, iconifySvg } from "./assets";
import { FONT_FILES, loadFontSet } from "./fonts";
import { renderSvg, type RenderEnv, type RenderExtras, type SvgResult } from "./render-svg";
import { dataDir } from "@/lib/server/data-dir";
import { addPngMetadata, exportMeta, htmlSnippet, svgWithMetadata } from "./metadata";
import type { StyleOptions } from "./options";

const ROOT = process.cwd();
let fontsPromise: Promise<Font[]> | undefined;
function serverFonts(): Promise<Font[]> {
  fontsPromise ??= loadFontSet(async (f) => {
    const b = await readFile(join(ROOT, "public", "fonts", f));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }, FONT_FILES);
  return fontsPromise;
}

interface IconifySet {
  icons: Record<string, { body: string; width?: number; height?: number }>;
  aliases?: Record<string, { parent: string }>;
  width?: number;
  height?: number;
}
let emojiData: Promise<{ chars: Record<string, string>; set: IconifySet } | undefined> | undefined;
function loadEmoji() {
  emojiData ??= (async () => {
    try {
      const dir = join(ROOT, "node_modules", "@iconify-json", "noto");
      const [chars, set] = await Promise.all([readFile(join(dir, "chars.json"), "utf8"), readFile(join(dir, "icons.json"), "utf8")]);
      return { chars: JSON.parse(chars) as Record<string, string>, set: JSON.parse(set) as IconifySet };
    } catch {
      return undefined;
    }
  })();
  return emojiData;
}

/** Returns the Noto color emoji SVG for a key like "1f44d-1f3fd" (server only). */
export async function emojiSvgForKey(key: string): Promise<string | undefined> {
  const d = await loadEmoji();
  if (!d) return undefined;
  let name = d.chars[key] ?? d.chars[key.replace(/-200d/g, "")];
  if (!name) return undefined;
  while (!d.set.icons[name] && d.set.aliases?.[name]) name = d.set.aliases[name].parent;
  const icon = d.set.icons[name];
  if (!icon) return undefined;
  return iconifySvg(icon.body, icon.width ?? d.set.width ?? 128, icon.height ?? d.set.height ?? 128);
}

/** Disk cache for downloaded font subsets so self-hosted renders work offline after first use. */
async function cachedFontFile(url: string): Promise<ArrayBuffer | undefined> {
  const dir = join(dataDir(), "font-cache");
  const file = join(dir, createHash("sha1").update(url).digest("hex") + ".ttf");
  try {
    const b = await readFile(file);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  } catch {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return undefined;
    const ab = await r.arrayBuffer();
    await mkdir(dir, { recursive: true }).catch(() => undefined);
    await writeFile(file, Buffer.from(ab)).catch(() => undefined);
    return ab;
  }
}

const loadAsset = createAssetLoader({
  emojiSvg: emojiSvgForKey,
  fontSubset: (family, text) => fontsourceSubset(fetch, family, text, cachedFontFile),
});

/** Downloads and normalizes an image to a PNG/JPEG data URI (resvg can't read WebP/AVIF). */
export async function imageToDataUri(url: string): Promise<string | undefined> {
  const { bytes, type } = await fetchImageSafely(url);
  if (type.includes("svg")) return `data:image/svg+xml;base64,${Buffer.from(bytes).toString("base64")}`;
  const img = sharp(bytes, { animated: false }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true });
  const meta = await sharp(bytes).metadata();
  const out = meta.hasAlpha ? await img.png().toBuffer() : await img.jpeg({ quality: 88 }).toBuffer();
  return `data:image/${meta.hasAlpha ? "png" : "jpeg"};base64,${out.toString("base64")}`;
}

export const serverEnv: RenderEnv = {
  fonts: serverFonts,
  loadAdditionalAsset: loadAsset,
  resolveImage: (u) => imageToDataUri(u),
};

export type ImageFormat = "png" | "jpeg" | "webp" | "svg" | "html";

export const MIME: Record<ImageFormat, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  html: "text/html; charset=utf-8",
};

export function rasterize(svg: SvgResult, scale: number): Uint8Array {
  const r = new Resvg(svg.svg, { fitTo: { mode: "width", value: Math.round(svg.width * scale) }, font: { loadSystemFonts: false } });
  return r.render().asPng();
}

export async function renderPostToFile(
  post: Post,
  style: StyleOptions,
  format: ImageFormat,
  extras: RenderExtras = {},
  alt = "",
): Promise<{ body: Uint8Array; mime: string; width: number; height: number }> {
  const svg = await renderSvg(post, style, serverEnv, extras);
  const meta = exportMeta(post);
  const w = Math.round(svg.width * style.scale);
  const h = Math.round(svg.height * style.scale);
  if (format === "svg") return { body: new TextEncoder().encode(svgWithMetadata(svg.svg, meta)), mime: MIME.svg, width: svg.width, height: svg.height };
  if (format === "html") return { body: new TextEncoder().encode(htmlSnippet(svg.svg, meta, alt || meta.title)), mime: MIME.html, width: svg.width, height: svg.height };
  const png = rasterize(svg, style.scale);
  if (format === "png") return { body: addPngMetadata(png, meta), mime: MIME.png, width: w, height: h };
  const exif = { IFD0: { ImageDescription: meta.comment, Artist: meta.author, Copyright: meta.source || "Custom post", Software: "PostFrame" } };
  const img = sharp(png).withExif(exif);
  const body = format === "jpeg" ? await img.flatten({ background: "#ffffff" }).jpeg({ quality: 92 }).toBuffer() : await img.webp({ quality: 92 }).toBuffer();
  return { body: new Uint8Array(body), mime: MIME[format], width: w, height: h };
}
