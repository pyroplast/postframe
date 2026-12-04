import "server-only";
import { PROVIDERS, type ModelConnector, type ProviderId } from "./types";

const ENV: { provider: ProviderId; key: string; model: string; base?: string; vision: boolean }[] = [
  { provider: "anthropic", key: "ANTHROPIC_API_KEY", model: "ANTHROPIC_MODEL", vision: true },
  { provider: "openai", key: "OPENAI_API_KEY", model: "OPENAI_MODEL", vision: true },
  { provider: "google", key: "GOOGLE_GENERATIVE_AI_API_KEY", model: "GOOGLE_MODEL", vision: true },
  { provider: "openrouter", key: "OPENROUTER_API_KEY", model: "OPENROUTER_MODEL", vision: false },
  { provider: "mistral", key: "MISTRAL_API_KEY", model: "MISTRAL_MODEL", vision: false },
  { provider: "groq", key: "GROQ_API_KEY", model: "GROQ_MODEL", vision: false },
  { provider: "openai-compatible", key: "OPENAI_COMPATIBLE_API_KEY", model: "OPENAI_COMPATIBLE_MODEL", base: "OPENAI_COMPATIBLE_BASE_URL", vision: false },
];

/** Connectors configured in .env for single-user self-hosting. Keys never leave the server. */
export function serverConnectors(): ModelConnector[] {
  const out: ModelConnector[] = [];
  for (const e of ENV) {
    const key = process.env[e.key]?.trim();
    const base = e.base ? process.env[e.base]?.trim() : undefined;
    if (e.provider === "openai-compatible" ? !base : !key) continue;
    out.push({
      id: `server:${e.provider}`,
      provider: e.provider,
      model: process.env[e.model]?.trim() || PROVIDERS[e.provider].defaultModel,
      apiKey: key || undefined,
      baseUrl: base,
      capabilities: { vision: process.env[`${e.key.replace(/_API_KEY$/, "")}_VISION`] === "1" || e.vision, json: true },
      origin: "server",
    });
  }
  return out;
}

export function publicServerConnectors(): Omit<ModelConnector, "apiKey" | "headers">[] {
  return serverConnectors().map(({ apiKey: _k, headers: _h, ...rest }) => rest);
}

export function findServerConnector(id: string): ModelConnector | undefined {
  return serverConnectors().find((c) => c.id === id);
}

/** Default connector for API/MCP calls: DEFAULT_AI_PROVIDER or the first configured one. */
export function defaultServerConnector(): ModelConnector | undefined {
  const all = serverConnectors();
  const pref = process.env.DEFAULT_AI_PROVIDER?.trim();
  return (pref && all.find((c) => c.provider === pref)) || all[0];
}
