/**
 * Editable price table, USD per 1 million tokens. Prices change: edit freely.
 * Keys are matched by provider and by the longest model-id prefix.
 */
export const PRICES: Record<string, Record<string, { input: number; output: number }>> = {
  anthropic: {
    "claude-opus-5-5": { input: 5, output: 25 },
    "claude-sonnet-5-5": { input: 3, output: 15 },
    "claude-haiku-5-5": { input: 1, output: 5 },
    "claude-fable-5-2": { input: 3, output: 15 },
    "claude-opus-4": { input: 15, output: 75 },
    "claude-sonnet-4": { input: 3, output: 15 },
    "claude-haiku-4": { input: 1, output: 5 },
  },
  openai: {
    "gpt-5-mini": { input: 0.25, output: 2 },
    "gpt-5-nano": { input: 0.05, output: 0.4 },
    "gpt-5": { input: 1.25, output: 10 },
    "gpt-4.1-mini": { input: 0.4, output: 1.6 },
    "gpt-4o-mini": { input: 0.15, output: 0.6 },
    "gpt-4o": { input: 2.5, output: 10 },
  },
  google: {
    "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
    "gemini-2.5-flash": { input: 0.3, output: 2.5 },
    "gemini-2.5-pro": { input: 1.25, output: 10 },
  },
  mistral: {
    "mistral-small": { input: 0.1, output: 0.3 },
    "mistral-medium": { input: 0.4, output: 2 },
    "mistral-large": { input: 2, output: 6 },
  },
  groq: {
    "llama-3.3-70b": { input: 0.59, output: 0.79 },
    "llama-3.1-8b": { input: 0.05, output: 0.08 },
  },
};

export function estimateCost(provider: string, model: string, inputTokens?: number, outputTokens?: number): number | undefined {
  if (inputTokens == null && outputTokens == null) return undefined;
  const table = PRICES[provider];
  if (!table) return undefined;
  const key = Object.keys(table)
    .filter((k) => model.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  if (!key) return undefined;
  const p = table[key];
  return ((inputTokens ?? 0) * p.input + (outputTokens ?? 0) * p.output) / 1_000_000;
}
