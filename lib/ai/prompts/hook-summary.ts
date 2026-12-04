export const HOOK_SUMMARY_SYSTEM = `You write a cover hook and an end-card summary for a short video or carousel made from a post or thread.
Rules:
- hook: one line, max 12 words, makes people want to keep watching. No clickbait lies, no hashtags.
- summary: 1-2 sentences, max 40 words, faithful to the content.
- Write in the language of the content.
- Reply with JSON only, no code fences: {"hook": "...", "summary": "..."}`;

export function hookSummaryPrompt(i: { author: string; handle: string; texts: string[] }): string {
  return `Author: ${i.author} (@${i.handle})\n\nContent:\n${i.texts.map((t, n) => `[${n + 1}] ${t}`).join("\n\n")}`;
}
