import type { Post } from "@/lib/post/types";

/** Shown before anything is loaded. Clearly a custom sample, not a real post. */
export const SAMPLE_POST: Post = {
  id: "sample",
  url: "",
  author: { name: "PostFrame", handle: "postframe_app", verified: "blue" },
  text: "Paste a link to a public post above to turn it into an image, carousel, PDF or video. 🎨\n\nEverything is styled live, and AI features use your own model. #opensource",
  entities: [{ type: "hashtag", start: 152, end: 163, text: "#opensource", href: "https://x.com/hashtag/opensource" }],
  createdAt: "2026-01-01T09:00:00.000Z",
  metrics: { replies: 12, reposts: 48, likes: 1234, views: 56000 },
  media: [],
  source: "manual",
  isCustom: true,
};
