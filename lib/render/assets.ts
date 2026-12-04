import type { Font } from "satori";

/** Converts an emoji grapheme to the Noto/Iconify key: lowercase hex code points joined by "-", no FE0F. */
export function emojiKey(segment: string): string {
  return Array.from(segment)
    .map((c) => c.codePointAt(0)!.toString(16))
    .filter((c) => c !== "fe0f")
    .join("-");
}

const CJK_FAMILY: Record<string, string> = {
  "ja-JP": "Noto Sans JP",
  "ko-KR": "Noto Sans KR",
  "zh-CN": "Noto Sans SC",
  "zh-TW": "Noto Sans TC",
  "zh-HK": "Noto Sans HK",
  "th-TH": "Noto Sans Thai",
  "bn-IN": "Noto Sans Bengali",
  "ta-IN": "Noto Sans Tamil",
  "ml-IN": "Noto Sans Malayalam",
  "te-IN": "Noto Sans Telugu",
  devanagari: "Noto Sans Devanagari",
  kannada: "Noto Sans Kannada",
  "ar-AR": "Noto Sans Arabic",
  "he-IL": "Noto Sans Hebrew",
  math: "Noto Sans Math",
  symbol: "Noto Sans Symbols 2",
  unknown: "Noto Sans",
};

export interface AssetBackends {
  /** Returns an SVG string for an emoji key, or undefined. */
  emojiSvg?: (key: string) => Promise<string | undefined>;
  /** Returns TTF files that together cover the given text for a Noto family. */
  fontSubset?: (family: string, text: string) => Promise<ArrayBuffer[] | undefined>;
}

function toDataUri(svg: string): string {
  const b64 = typeof Buffer !== "undefined" ? Buffer.from(svg).toString("base64") : btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${b64}`;
}

let fontCounter = 0;

/** Satori passes ambiguous Han text as "ja-JP|zh-CN|…"; pick by script cues. */
export function pickLocale(code: string, segment: string): string {
  const options = code.split("|");
  if (options.length === 1) return options[0];
  if (/[\u3040-\u30ff]/.test(segment) && options.includes("ja-JP")) return "ja-JP";
  if (/[\uac00-\ud7af\u1100-\u11ff]/.test(segment) && options.includes("ko-KR")) return "ko-KR";
  if (options.includes("zh-CN")) return "zh-CN";
  return options[0];
}

/** Builds satori's loadAdditionalAsset with caching. */
export function createAssetLoader(b: AssetBackends) {
  const emojiCache = new Map<string, Promise<string | undefined>>();
  const fontCache = new Map<string, Promise<Font[]>>();
  return async (code: string, segment: string): Promise<string | Font[]> => {
    if (code === "emoji") {
      if (!b.emojiSvg) return [];
      const key = emojiKey(segment);
      let p = emojiCache.get(key);
      if (!p) {
        p = b.emojiSvg(key).then((svg) => (svg ? toDataUri(svg) : undefined)).catch(() => undefined);
        emojiCache.set(key, p);
      }
      return (await p) ?? [];
    }
    if (!b.fontSubset) return [];
    const family = CJK_FAMILY[pickLocale(code, segment)] ?? CJK_FAMILY.unknown;
    const ck = `${family}\u0000${segment}`;
    let p = fontCache.get(ck);
    if (!p) {
      p = b
        .fontSubset(family, segment)
        .then((files) => (files ?? []).map((data) => ({ name: `${family} #${++fontCounter}`, data, weight: 400 as const, style: "normal" as const })))
        .catch(() => []);
      fontCache.set(ck, p);
    }
    return p;
  };
}

interface FontsourceMeta {
  unicodeRange: Record<string, string>;
  variants: Record<string, Record<string, Record<string, { url: { ttf?: string } }>>>;
}

const metaCache = new Map<string, Promise<FontsourceMeta | undefined>>();

function parseRanges(r: string): [number, number][] {
  return r.split(",").map((part) => {
    const [a, b] = part.trim().replace(/^U\+/i, "").split("-");
    const lo = parseInt(a, 16);
    return [lo, b ? parseInt(b, 16) : lo];
  });
}

/**
 * Fetches the Fontsource TTF subsets of a family that cover `text`. Fontsource splits CJK
 * fonts into ~100 unicode-range files, so only a few small files are needed per post.
 * `fetchFile` lets the server add a disk cache.
 */
export async function fontsourceSubset(
  fetchFn: typeof fetch,
  family: string,
  text: string,
  fetchFile: (url: string) => Promise<ArrayBuffer | undefined> = async (u) => {
    const r = await fetchFn(u);
    return r.ok ? r.arrayBuffer() : undefined;
  },
): Promise<ArrayBuffer[] | undefined> {
  const id = family.toLowerCase().replace(/ /g, "-");
  let mp = metaCache.get(id);
  if (!mp) {
    mp = fetchFn(`https://api.fontsource.org/v1/fonts/${id}`)
      .then((r) => (r.ok ? (r.json() as Promise<FontsourceMeta>) : undefined))
      .catch(() => undefined);
    metaCache.set(id, mp);
  }
  const meta = await mp;
  if (!meta) return undefined;
  const variants = meta.variants["400"]?.normal ?? {};
  const cps = new Set(Array.from(text).map((c) => c.codePointAt(0)!));
  const keys: string[] = [];
  for (const [rawKey, range] of Object.entries(meta.unicodeRange)) {
    const ranges = parseRanges(range);
    let hit = false;
    for (const cp of cps) {
      if (ranges.some(([lo, hi]) => cp >= lo && cp <= hi)) {
        hit = true;
        cps.delete(cp);
      }
    }
    if (hit) keys.push(rawKey.replace(/^\[|\]$/g, ""));
    if (cps.size === 0) break;
  }
  const urls = keys.map((k) => variants[k]?.url.ttf).filter((u): u is string => !!u);
  const files = await Promise.all(urls.map((u) => fetchFile(u).catch(() => undefined)));
  return files.filter((f): f is ArrayBuffer => !!f);
}

/** Wraps an Iconify icon body in an SVG document. */
export function iconifySvg(body: string, width = 128, height = 128): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${body}</svg>`;
}
