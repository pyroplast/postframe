/** Normalized post model shared by every source, the renderer, the API and the MCP server. */

export type VerifiedType = "none" | "blue" | "business" | "government";

export interface PostAuthor {
  name: string;
  handle: string;
  avatarUrl?: string;
  verified: VerifiedType;
}

export type EntityType = "mention" | "hashtag" | "url" | "cashtag";

/** `start`/`end` are code-point offsets into `Post.text` (end exclusive). */
export interface PostEntity {
  type: EntityType;
  start: number;
  end: number;
  /** Text as displayed, e.g. "@vercel", "#oscars", "vercel.com/blog…". */
  text: string;
  /** Target URL (expanded link, profile URL, hashtag search). */
  href: string;
}

export interface PostMedia {
  type: "photo" | "video" | "gif";
  /** Image URL for photos, poster image for videos and GIFs. */
  url: string;
  /** Best MP4 variant for videos and GIFs. */
  videoUrl?: string;
  width: number;
  height: number;
  alt?: string;
  durationMs?: number;
}

export interface PostMetrics {
  replies?: number;
  reposts?: number;
  quotes?: number;
  likes?: number;
  views?: number;
  bookmarks?: number;
}

export interface LinkCard {
  url: string;
  title: string;
  description?: string;
  domain?: string;
  imageUrl?: string;
  /** "large" shows a full-width image, "small" a thumbnail. */
  size: "large" | "small";
}

export interface ReplyContext {
  id?: string;
  handle: string;
}

export type PostSourceName = "syndication" | "x-api" | "oembed" | "manual";

export interface Post {
  id: string;
  url: string;
  author: PostAuthor;
  text: string;
  entities: PostEntity[];
  /** ISO 8601 */
  createdAt: string;
  lang?: string;
  metrics: PostMetrics;
  media: PostMedia[];
  quoted?: Post;
  card?: LinkCard;
  replyTo?: ReplyContext;
  conversationId?: string;
  source: PostSourceName;
  /** True for posts typed in manual mode. Shown as "custom post" in the UI and file metadata. */
  isCustom: boolean;
  /** True when the source only returned the first part of a long post. */
  truncated?: boolean;
  /** Set when the text was machine-translated; holds the original language name. */
  translatedFrom?: string;
}

export interface Thread {
  posts: Post[];
  /** False when we could not prove we found every post of the thread. */
  complete: boolean;
  note?: string;
}

export function postUrl(handle: string, id: string): string {
  return `https://x.com/${handle || "i"}/status/${id}`;
}
