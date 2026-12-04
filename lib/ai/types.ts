export type ProviderId = "anthropic" | "openai" | "google" | "openrouter" | "mistral" | "groq" | "openai-compatible";

export interface ModelConnector {
  /** User-chosen name, e.g. "My Claude". Unique per user. */
  id: string;
  provider: ProviderId;
  /** Required for openai-compatible (Ollama, LM Studio, vLLM, Azure, LiteLLM). */
  baseUrl?: string;
  model: string;
  /** Optional for local endpoints. */
  apiKey?: string;
  /** Extra headers for gateways. */
  headers?: Record<string, string>;
  capabilities: { vision: boolean; json: boolean };
  /** Speech-to-text model for video subtitles (OpenAI, Groq, OpenAI-compatible). Gemini uses `model`. */
  transcriptionModel?: string;
  /** Where requests are sent from. "auto" picks browser-direct when the provider allows it. */
  callFrom?: "auto" | "browser" | "relay";
  /** "server" connectors come from .env and are read-only in the UI. */
  origin?: "browser" | "server";
}

export const PROVIDERS: Record<ProviderId, { label: string; defaultModel: string; browserDirect: boolean; keyRequired: boolean; listModels: boolean; docs: string }> = {
  anthropic: { label: "Anthropic (Claude)", defaultModel: "claude-sonnet-5-5", browserDirect: true, keyRequired: true, listModels: true, docs: "https://console.anthropic.com/settings/keys" },
  openai: { label: "OpenAI", defaultModel: "gpt-5-mini", browserDirect: true, keyRequired: true, listModels: true, docs: "https://platform.openai.com/api-keys" },
  google: { label: "Google Gemini", defaultModel: "gemini-2.5-flash", browserDirect: true, keyRequired: true, listModels: true, docs: "https://aistudio.google.com/apikey" },
  openrouter: { label: "OpenRouter", defaultModel: "anthropic/claude-sonnet-5.5", browserDirect: true, keyRequired: true, listModels: true, docs: "https://openrouter.ai/keys" },
  mistral: { label: "Mistral", defaultModel: "mistral-small-latest", browserDirect: false, keyRequired: true, listModels: true, docs: "https://console.mistral.ai/api-keys" },
  groq: { label: "Groq", defaultModel: "llama-3.3-70b-versatile", browserDirect: false, keyRequired: true, listModels: true, docs: "https://console.groq.com/keys" },
  "openai-compatible": { label: "OpenAI-compatible (Ollama, LM Studio, vLLM, LiteLLM, Azure)", defaultModel: "llama3.2", browserDirect: true, keyRequired: false, listModels: true, docs: "https://github.com/ollama/ollama/blob/main/docs/openai.md" },
};

export type TaskId = "translate" | "caption" | "alt-text" | "carousel-plan" | "hook-summary" | "style-suggestion";

export const TASKS: Record<TaskId, { label: string; description: string }> = {
  translate: { label: "Translate", description: "Translate a post or thread, keeping mentions, hashtags, links and line breaks." },
  caption: { label: "Caption writer", description: "Write three caption variants for Instagram, TikTok or LinkedIn." },
  "alt-text": { label: "Alt text", description: "Describe the exported image for screen readers." },
  "carousel-plan": { label: "Carousel planner", description: "Split a thread into slides that fit the chosen size." },
  "hook-summary": { label: "Hook & summary", description: "A one-line hook for the cover and a short summary for the end card." },
  "style-suggestion": { label: "Style suggestion", description: "Suggest a background and theme from the post's mood." },
};

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface TaskResult<T> {
  output: T;
  text: string;
  usage: Usage;
  /** USD, when the provider/model has a known price. */
  costUsd?: number;
  latencyMs: number;
  attempts: number;
}

export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: "auth" | "not-found" | "unreachable" | "rate-limit" | "server" | "invalid-output" | "timeout" | "config" | "unknown",
  ) {
    super(message);
    this.name = "AiError";
  }
}
