import "server-only";
import { z } from "zod";
import { connectorSchema } from "@/lib/ai/connector-schema";
import { defaultServerConnector, findServerConnector } from "@/lib/ai/server-connectors";
import { AiError, type ModelConnector } from "@/lib/ai/types";

export const connectorRef = z.object({
  /** A full connector sent by the browser (keys travel per request and are never stored or logged). */
  connector: connectorSchema.optional(),
  /** Or the id of a server connector from .env, e.g. "server:anthropic". */
  connectorId: z.string().optional(),
});

export function resolveConnector(ref: z.infer<typeof connectorRef>): ModelConnector {
  if (ref.connector) {
    if (ref.connector.origin === "server") throw new AiError("Server connectors are referenced by connectorId.", "config");
    return { ...ref.connector, origin: "browser" };
  }
  if (ref.connectorId) {
    const c = findServerConnector(ref.connectorId);
    if (!c) throw new AiError(`Unknown server connector "${ref.connectorId}".`, "config");
    return c;
  }
  const d = defaultServerConnector();
  if (!d) throw new AiError("No model connected. Add a connector in Settings → Models, or set a provider key in .env.", "config");
  return d;
}

export function aiErrorResponse(e: unknown): Response {
  const err = e instanceof AiError ? e : new AiError(e instanceof Error ? e.message : String(e), "unknown");
  const status = err.kind === "config" ? 400 : err.kind === "auth" ? 401 : err.kind === "not-found" ? 404 : err.kind === "rate-limit" ? 429 : err.kind === "timeout" ? 504 : 502;
  return Response.json({ error: err.message, kind: err.kind }, { status, headers: { "cache-control": "no-store" } });
}
