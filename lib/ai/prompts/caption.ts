export const CAPTION_SYSTEM = `You write captions for people who repost a public post as an image on another platform.
Rules:
- Write exactly 3 different caption variants.
- Credit the original author by handle (e.g. "via @handle") in every variant.
- Respect the platform: Instagram (friendly, line breaks allowed, up to ~150 words), TikTok (short, punchy, under 150 characters), LinkedIn (professional, 2-4 short paragraphs, no slang).
- Never invent facts that are not in the post.
- If hashtags are requested, give 3-8 relevant hashtags per variant (without "#" duplicates in the caption itself); otherwise return an empty array.
- Reply with JSON only, no code fences: {"variants": [{"caption": "...", "hashtags": ["tag1", "tag2"]}, ...]}`;

export function captionPrompt(i: { text: string; author: string; handle: string; platform: string; tone: string; hashtags: boolean; language?: string }): string {
  return [
    `Platform: ${i.platform}`,
    `Tone: ${i.tone}`,
    `Hashtags: ${i.hashtags ? "yes" : "no"}`,
    i.language ? `Write in: ${i.language}` : "Write in the language of the post.",
    `Author: ${i.author} (@${i.handle})`,
    "Post:",
    i.text,
  ].join("\n");
}
