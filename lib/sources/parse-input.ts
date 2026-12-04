/** Parses user input (URLs, bare IDs, lists) into post IDs. */

const HOSTS = new Set([
  "x.com",
  "twitter.com",
  "mobile.twitter.com",
  "mobile.x.com",
  "m.twitter.com",
  "www.twitter.com",
  "www.x.com",
  "fxtwitter.com",
  "vxtwitter.com",
  "fixupx.com",
  "fixvx.com",
  "d.fxtwitter.com",
  "nitter.net",
]);

export interface ParsedRef {
  id: string;
  handle?: string;
  input: string;
}

const ID_RE = /^\d{1,25}$/;

export function parsePostRef(raw: string): ParsedRef | null {
  const input = raw.trim();
  if (!input) return null;
  if (ID_RE.test(input)) return { id: input, input };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  // /{handle}/status/{id}[/photo/1] or /i/status/{id} or /i/web/status/{id} or /{handle}/statuses/{id}
  const idx = parts.findIndex((p) => p === "status" || p === "statuses");
  if (idx < 0 || !parts[idx + 1]) return null;
  const id = parts[idx + 1].replace(/\D.*$/, "");
  if (!ID_RE.test(id)) return null;
  const handle = idx > 0 && parts[0] !== "i" ? parts[0] : undefined;
  return { id, handle, input };
}

/** Splits pasted text (newlines, spaces, commas) into unique refs, keeping order. */
export function parseManyRefs(text: string): { refs: ParsedRef[]; invalid: string[] } {
  const tokens = text.split(/[\s,]+/).map((t) => t.trim()).filter(Boolean);
  const refs: ParsedRef[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const t of tokens) {
    const ref = parsePostRef(t);
    if (!ref) {
      invalid.push(t);
      continue;
    }
    if (seen.has(ref.id)) continue;
    seen.add(ref.id);
    refs.push(ref);
  }
  return { refs, invalid };
}
