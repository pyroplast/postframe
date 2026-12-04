import type { PostEntity, EntityType } from "@/lib/post/types";

/** Raw entity as returned by X with code-point indices into the raw (HTML-escaped) text. */
export interface RawEntity {
  type: EntityType | "media";
  start: number;
  end: number;
  display: string;
  href: string;
}

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
};

export function decodeHtml(s: string): string {
  return s
    .replace(/&(amp|lt|gt|quot|apos|#39);/g, (m) => HTML_ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
}

/**
 * Builds clean display text plus entities with code-point offsets into that text.
 * Media links are dropped, t.co links become their display URL, HTML escapes are decoded.
 */
export function normalizeText(
  rawText: string,
  rawEntities: RawEntity[],
  range?: [number, number],
  decode = true,
): { text: string; entities: PostEntity[] } {
  const cps = Array.from(rawText);
  const [from, to] = range ?? [0, cps.length];
  const sorted = rawEntities
    .filter((e) => e.start >= from && e.end <= to && e.end > e.start)
    .sort((a, b) => a.start - b.start);

  let out = "";
  let outLen = 0; // in code points
  const entities: PostEntity[] = [];
  let pos = from;
  const pushPlain = (s: string) => {
    const decoded = decode ? decodeHtml(s) : s;
    out += decoded;
    outLen += Array.from(decoded).length;
  };
  for (const e of sorted) {
    if (e.start < pos) continue; // overlapping, skip
    pushPlain(cps.slice(pos, e.start).join(""));
    pos = e.end;
    if (e.type === "media") continue;
    const display = decode ? decodeHtml(e.display) : e.display;
    const len = Array.from(display).length;
    entities.push({ type: e.type, start: outLen, end: outLen + len, text: display, href: e.href });
    out += display;
    outLen += len;
  }
  pushPlain(cps.slice(pos, to).join(""));

  // Trim trailing whitespace that was left behind by removed media links.
  const trimmed = out.replace(/\s+$/u, "");
  const trimmedLen = Array.from(trimmed).length;
  return { text: trimmed, entities: entities.filter((e) => e.end <= trimmedLen) };
}

/** Finds entities in plain text (used by manual mode and oEmbed). */
export function detectEntities(text: string): PostEntity[] {
  const entities: PostEntity[] = [];
  const re =
    /(https?:\/\/[^\s]+)|(?<![\p{L}\p{N}_])@([A-Za-z0-9_]{1,15})|(?<![\p{L}\p{N}_&])#([\p{L}\p{N}_]+)|(?<![\p{L}\p{N}_])\$([A-Za-z]{1,6}(?:[._][A-Za-z]{1,2})?)(?![\p{L}\p{N}_])/gu;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    const start = Array.from(text.slice(0, idx)).length;
    const raw = m[0];
    const end = start + Array.from(raw).length;
    if (m[1]) {
      const clean = raw.replace(/[.,!?)]+$/, "");
      const cleanEnd = start + Array.from(clean).length;
      entities.push({ type: "url", start, end: cleanEnd, text: clean.replace(/^https?:\/\/(www\.)?/, ""), href: clean });
    } else if (m[2]) entities.push({ type: "mention", start, end, text: raw, href: `https://x.com/${m[2]}` });
    else if (m[3]) entities.push({ type: "hashtag", start, end, text: raw, href: `https://x.com/hashtag/${encodeURIComponent(m[3])}` });
    else if (m[4]) entities.push({ type: "cashtag", start, end, text: raw, href: `https://x.com/search?q=%24${m[4]}` });
  }
  return entities;
}

/** For url entities detected in manual mode, the text shown equals the raw substring. Rebuild text if needed. */
export function applyDetectedEntities(text: string): { text: string; entities: PostEntity[] } {
  const ents = detectEntities(text);
  // Rewrite url display text to the shortened form so the card shows clean links.
  const raw: RawEntity[] = ents.map((e) => ({ type: e.type, start: e.start, end: e.end, display: e.text, href: e.href }));
  return normalizeText(text, raw, undefined, false);
}
