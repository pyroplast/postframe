import { verifyApiKey } from "./api-keys";
import { rateLimit } from "./rate-limit";

export function apiError(message: string, status = 400, headers: Record<string, string> = {}): Response {
  return Response.json({ error: message }, { status, headers: { "cache-control": "no-store", ...headers } });
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/**
 * Host is localhost and every forwarded address (Next's own server adds the socket address)
 * is loopback, so a reverse proxy relaying outside clients never counts as local.
 */
export function isLocalRequest(req: Request): boolean {
  const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) return false;
  const fwd = req.headers.get("x-forwarded-for");
  if (!fwd) return true;
  return fwd.split(",").every((a) => LOOPBACK.has(a.trim()));
}

/**
 * Authenticates an /api/v1 request: `Authorization: Bearer pf_…` or `x-api-key: pf_…`.
 * With API_ALLOW_LOCAL_NO_AUTH=1, requests to localhost need no key (only enable this when the
 * server listens on 127.0.0.1). Applies the per-key rate limit and returns headers to add.
 */
export function authenticate(req: Request): { ok: true; keyId: string; headers: Record<string, string> } | { ok: false; response: Response } {
  const raw = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? req.headers.get("x-api-key") ?? "";
  let keyId: string;
  if (raw) {
    const k = verifyApiKey(raw.trim());
    if (!k) return { ok: false, response: apiError("Invalid or revoked API key.", 401, { "www-authenticate": "Bearer" }) };
    keyId = k.id;
  } else if (process.env.API_ALLOW_LOCAL_NO_AUTH === "1" && isLocalRequest(req)) {
    keyId = "local";
  } else {
    return { ok: false, response: apiError("Missing API key. Send `Authorization: Bearer pf_…`. Create one with `npm run api-key -- create <name>`.", 401, { "www-authenticate": "Bearer" }) };
  }
  const rl = rateLimit(keyId);
  const headers = { "x-ratelimit-limit": String(rl.limit), "x-ratelimit-remaining": String(rl.remaining), "x-ratelimit-reset": String(rl.reset) };
  if (!rl.ok) return { ok: false, response: apiError("Rate limit exceeded. Try again in a minute.", 429, { ...headers, "retry-after": String(Math.max(1, rl.reset - Math.floor(Date.now() / 1000))) }) };
  return { ok: true, keyId, headers };
}

/** Wraps a v1 handler with auth, rate limiting and JSON errors. */
export function v1<C>(handler: (req: Request, ctx: C, auth: { keyId: string }) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const a = authenticate(req);
    if (!a.ok) return a.response;
    try {
      const res = await handler(req, ctx, { keyId: a.keyId });
      for (const [k, v] of Object.entries(a.headers)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = (e as { status?: number }).status ?? (e instanceof Error && e.name === "ZodError" ? 400 : /not found|deleted|private|could not load/i.test(msg) ? 404 : 500);
      return apiError(msg, status, a.headers);
    }
  };
}
