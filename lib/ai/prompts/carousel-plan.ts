export const CAROUSEL_SYSTEM = `You plan carousels (multi-slide posts) from a thread.
Rules:
- Each slide shows text from one or more consecutive thread posts. Keep the original wording; you may split a long post across slides at sentence boundaries, but never rewrite it.
- A slide may hold at most the given number of characters.
- Keep the thread order. Every post's text must appear exactly once across all slides.
- If a title slide is requested, write a short title (max 8 words) and an optional subtitle (max 20 words) that summarize the thread.
- If a summary slide is requested, write a summary of 2-3 short sentences.
- Reply with JSON only, no code fences:
{"title": {"title": "...", "subtitle": "..."} | null, "slides": [{"items": [{"postId": "...", "text": "..."}]}], "summary": "..." | null}`;

export function carouselPrompt(i: { posts: { id: string; text: string }[]; maxChars: number; title: boolean; summary: boolean }): string {
  return [`Max characters per slide: ${i.maxChars}`, `Title slide: ${i.title ? "yes" : "no"}`, `Summary slide: ${i.summary ? "yes" : "no"}`, `Thread posts (JSON):\n${JSON.stringify(i.posts, null, 2)}`].join("\n");
}
