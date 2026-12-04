import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isAllowedMediaUrl } from "./media-allowlist";

function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    return l === "::1" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l === "::" || l.startsWith("::ffff:127.") || l.startsWith("::ffff:10.") || l.startsWith("::ffff:192.168.");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/**
 * Fetches a user-supplied image URL on the server. X media hosts are always allowed;
 * other hosts must be https and must not resolve to private addresses (SSRF guard).
 */
export async function fetchImageSafely(raw: string, maxBytes = 15 * 1024 * 1024): Promise<{ bytes: Uint8Array; type: string }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid image URL");
  }
  if (!isAllowedMediaUrl(raw)) {
    if (url.protocol !== "https:") throw new Error("Image URLs must use https");
    const addrs = await lookup(url.hostname, { all: true });
    if (addrs.some((a) => isPrivate(a.address))) throw new Error("Image host is not allowed");
  }
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Image fetch failed (${res.status})`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) throw new Error("URL is not an image");
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new Error("Image too large");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error("Image too large");
  return { bytes, type };
}
