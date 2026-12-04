export const TRANSLATE_SYSTEM = `You are a careful translator for social media posts.
Rules:
- Translate every item into the target language. Keep the tone, emoji and line breaks.
- Tokens like ⟦0⟧, ⟦1⟧ stand for mentions, hashtags, links and cashtags. Copy every token exactly once, unchanged, in a natural position.
- Do not add notes, quotes, or explanations.
- Reply with JSON only, no code fences: {"sourceLanguage": "<English name of the source language>", "translations": ["...", "..."]} with one translation per input item, in the same order.`;

export function translatePrompt(items: string[], targetLanguage: string): string {
  return `Target language: ${targetLanguage}\n\nItems (JSON array):\n${JSON.stringify(items, null, 2)}`;
}
