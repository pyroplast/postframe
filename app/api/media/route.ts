import { isAllowedMediaUrl } from "@/lib/server/media-allowlist";
import { jsonError } from "@/lib/server/source-context";

const MAX_BYTES = 200 * 1024 * 1024;

/** Proxies X media (avatars, photos, video) so exports never fail on CORS. Allowlisted hosts only. */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("url");
  const target = raw ? isAllowedMediaUrl(raw) : null;
  if (!target) return jsonError("Only X media hosts are allowed.", 400);
  const headers: Record<string, string> = {};
  const range = req.headers.get("range");
  if (range) headers.range = range;
  let upstream: Response;
  try {
    upstream = await fetch(target, { headers, signal: AbortSignal.timeout(30000) });
  } catch (e) {
    return jsonError(`Media fetch failed: ${(e as Error).message}`, 502);
  }
  if (!upstream.ok && upstream.status !== 206) return jsonError(`Upstream returned ${upstream.status}`, upstream.status === 404 ? 404 : 502);
  const len = Number(upstream.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) return jsonError("Media too large.", 413);
  const out = new Headers();
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  out.set("cache-control", "public, max-age=86400, immutable");
  out.set("access-control-allow-origin", "*");
  return new Response(upstream.body, { status: upstream.status, headers: out });
}
