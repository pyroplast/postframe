import type { SourceContext } from "@/lib/sources/types";

/** Builds a source context for server routes. The user's X token may come per-request or from env. */
export function serverSourceContext(req: Request): SourceContext {
  const header = req.headers.get("x-postframe-x-token")?.trim();
  return {
    fetch: (u, i) => fetch(u, i),
    xBearerToken: header || process.env.X_BEARER_TOKEN || undefined,
    signal: AbortSignal.timeout(15000),
  };
}

export function jsonError(message: string, status = 400, extra: Record<string, unknown> = {}): Response {
  return Response.json({ error: message, ...extra }, { status });
}
