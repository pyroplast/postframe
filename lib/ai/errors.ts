import { APICallError, RetryError } from "ai";
import { AiError, type ModelConnector } from "./types";
import { humanizeFetchFailure } from "./providers";

/** Turns provider errors into short messages users can act on. Never includes keys or headers. */
export function humanizeError(e: unknown, c: ModelConnector): AiError {
  if (e instanceof AiError) return e;
  const err = RetryError.isInstance(e) ? e.lastError : e;
  if (APICallError.isInstance(err)) {
    const s = err.statusCode;
    const body = (err.responseBody ?? "").slice(0, 300);
    if (s === 401 || s === 403) return new AiError(`Invalid API key for ${c.id}.`, "auth");
    if (s === 404 || /model.*(not.*found|does not exist)|unknown model/i.test(body)) return new AiError(`Model not found: "${c.model}". Use "Fetch models" to pick a valid one.`, "not-found");
    if (s === 429) return new AiError("Rate limited by the provider. Try again in a moment.", "rate-limit");
    if (s && s >= 500) return new AiError(`The provider had a server error (HTTP ${s}).`, "server");
    if (s === 400) return new AiError(`The provider rejected the request: ${extractMessage(body) ?? err.message}`, "unknown");
    if (!s) return humanizeFetchFailure(c, err.cause ?? err);
    return new AiError(`${err.message} (HTTP ${s})`, "unknown");
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|Failed to fetch|NetworkError|Load failed/i.test(msg)) return humanizeFetchFailure(c, err);
  if (/abort|timeout/i.test(msg)) return new AiError("The model took too long to answer (timeout).", "timeout");
  return new AiError(msg.replace(/(sk|key)-[A-Za-z0-9_-]{8,}/g, "[redacted]"), "unknown");
}

function extractMessage(body: string): string | undefined {
  try {
    const j = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    return typeof j.error === "string" ? j.error : (j.error?.message ?? j.message);
  } catch {
    return undefined;
  }
}
