import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogle } from "@ai-sdk/google";
import { createMistral } from "@ai-sdk/mistral";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import { AiError, PROVIDERS, type ModelConnector } from "./types";

type FetchFn = typeof fetch;

/** Builds an AI SDK language model for a connector. `fetchImpl` lets tests and the relay intercept calls. */
export function createModel(c: ModelConnector, opts: { browser?: boolean; fetchImpl?: FetchFn } = {}): LanguageModel {
  const headers = { ...(c.headers ?? {}) };
  const fetchImpl = opts.fetchImpl;
  if (PROVIDERS[c.provider].keyRequired && !c.apiKey) throw new AiError(`The connector "${c.id}" has no API key.`, "config");
  switch (c.provider) {
    case "anthropic":
      if (opts.browser) headers["anthropic-dangerous-direct-browser-access"] = "true";
      return createAnthropic({ apiKey: c.apiKey, baseURL: c.baseUrl || undefined, headers, fetch: fetchImpl })(c.model);
    case "openai":
      return createOpenAI({ apiKey: c.apiKey, baseURL: c.baseUrl || undefined, headers, fetch: fetchImpl }).chat(c.model);
    case "google":
      return createGoogle({ apiKey: c.apiKey, baseURL: c.baseUrl || undefined, headers, fetch: fetchImpl })(c.model);
    case "openrouter":
      return createOpenRouter({ apiKey: c.apiKey, baseURL: c.baseUrl || undefined, headers: { "X-Title": "PostFrame", ...headers }, fetch: fetchImpl })(c.model);
    case "mistral":
      return createMistral({ apiKey: c.apiKey, baseURL: c.baseUrl || undefined, headers, fetch: fetchImpl })(c.model);
    case "groq":
      return createGroq({ apiKey: c.apiKey, baseURL: c.baseUrl || undefined, headers, fetch: fetchImpl })(c.model);
    case "openai-compatible": {
      if (!c.baseUrl) throw new AiError(`The connector "${c.id}" needs a base URL (for Ollama: http://localhost:11434/v1).`, "config");
      return createOpenAICompatible({ name: "openai-compatible", baseURL: c.baseUrl.replace(/\/$/, ""), apiKey: c.apiKey || undefined, headers, includeUsage: true, fetch: fetchImpl }).chatModel(c.model);
    }
  }
}

/** True when this connector should be called straight from the browser. */
export function callsFromBrowser(c: ModelConnector): boolean {
  if (c.origin === "server") return false;
  if (c.callFrom === "browser") return true;
  if (c.callFrom === "relay") return false;
  if (c.provider === "openai-compatible") return isLocalUrl(c.baseUrl);
  return PROVIDERS[c.provider].browserDirect;
}

export function isLocalUrl(u?: string): boolean {
  if (!u) return false;
  try {
    const h = new URL(u).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".local") || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h);
  } catch {
    return false;
  }
}

/** Lists model IDs for a connector, where the provider supports it. */
export async function listModels(c: ModelConnector, fetchImpl: FetchFn = fetch): Promise<string[]> {
  const h: Record<string, string> = { ...(c.headers ?? {}) };
  let url: string;
  switch (c.provider) {
    case "anthropic":
      url = `${c.baseUrl || "https://api.anthropic.com/v1"}/models?limit=100`;
      h["x-api-key"] = c.apiKey ?? "";
      h["anthropic-version"] = "2023-06-01";
      h["anthropic-dangerous-direct-browser-access"] = "true";
      break;
    case "google":
      url = `${c.baseUrl || "https://generativelanguage.googleapis.com/v1beta"}/models?pageSize=200&key=${encodeURIComponent(c.apiKey ?? "")}`;
      break;
    case "openrouter":
      url = `${c.baseUrl || "https://openrouter.ai/api/v1"}/models`;
      break;
    case "groq":
      url = `${c.baseUrl || "https://api.groq.com/openai/v1"}/models`;
      h.authorization = `Bearer ${c.apiKey}`;
      break;
    case "mistral":
      url = `${c.baseUrl || "https://api.mistral.ai/v1"}/models`;
      h.authorization = `Bearer ${c.apiKey}`;
      break;
    case "openai":
      url = `${c.baseUrl || "https://api.openai.com/v1"}/models`;
      h.authorization = `Bearer ${c.apiKey}`;
      break;
    case "openai-compatible":
      url = `${(c.baseUrl ?? "").replace(/\/$/, "")}/models`;
      if (c.apiKey) h.authorization = `Bearer ${c.apiKey}`;
      break;
  }
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: h, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw humanizeFetchFailure(c, e);
  }
  if (res.status === 401 || res.status === 403) throw new AiError("Invalid API key.", "auth");
  if (!res.ok) throw new AiError(`Could not list models (HTTP ${res.status}).`, "server");
  const j = (await res.json()) as { data?: { id: string }[]; models?: { name: string }[] };
  const ids = j.data?.map((m) => m.id) ?? j.models?.map((m) => m.name.replace(/^models\//, "")) ?? [];
  return [...new Set(ids)].sort();
}

export function humanizeFetchFailure(c: ModelConnector, e: unknown): AiError {
  const msg = e instanceof Error ? e.message : String(e);
  if (/abort|timeout/i.test(msg)) return new AiError("The model took too long to answer (timeout).", "timeout");
  if (c.provider === "openai-compatible" && isLocalUrl(c.baseUrl)) {
    const ollama = c.baseUrl?.includes("11434");
    return new AiError(`Endpoint unreachable: ${c.baseUrl}. ${ollama ? "Is Ollama running? (and for browser calls, start it with OLLAMA_ORIGINS=* )" : "Is your local server running, and does it allow requests from this page (CORS)?"}`, "unreachable");
  }
  return new AiError(`Endpoint unreachable: ${msg}`, "unreachable");
}
