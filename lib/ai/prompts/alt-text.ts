export const ALT_TEXT_SYSTEM = `You write alt text for images of social media posts, for screen-reader users.
Rules:
- Start with what it is: "Screenshot-style image of a post by <name> (@handle)".
- Include the full post text (shorten only if it is longer than 600 characters).
- Briefly describe attached photos or video stills and the visual style (background, theme) in one sentence.
- No "image of an image", no hashtags lists, no emoji descriptions beyond what matters.
- Reply with JSON only, no code fences: {"alt": "..."}`;

export function altTextPrompt(i: { text: string; author: string; handle: string; media: string[]; style: string; quoted?: string }): string {
  return [
    `Author: ${i.author} (@${i.handle})`,
    `Post text:\n${i.text}`,
    i.quoted ? `Quoted post:\n${i.quoted}` : "",
    i.media.length ? `Attached media descriptions (may be empty): ${i.media.join(" | ")}` : "No attached media.",
    `Visual style: ${i.style}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
