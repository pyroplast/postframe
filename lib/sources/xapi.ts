import type { LinkCard, Post, PostMedia, Thread, VerifiedType } from "@/lib/post/types";
import { postUrl } from "@/lib/post/types";
import { normalizeText, type RawEntity } from "./text";
import { SourceError, type PostSource, type SourceContext } from "./types";

/* Minimal typings for the X API v2 fields we request. */
interface XEntities {
  hashtags?: { start: number; end: number; tag: string }[];
  cashtags?: { start: number; end: number; tag: string }[];
  mentions?: { start: number; end: number; username: string }[];
  urls?: {
    start: number;
    end: number;
    url: string;
    expanded_url: string;
    display_url: string;
    media_key?: string;
    title?: string;
    description?: string;
    images?: { url: string; width: number; height: number }[];
  }[];
}
interface XTweet {
  id: string;
  text: string;
  author_id: string;
  created_at: string;
  lang?: string;
  conversation_id?: string;
  in_reply_to_user_id?: string;
  entities?: XEntities;
  note_tweet?: { text: string; entities?: XEntities };
  public_metrics?: {
    retweet_count: number;
    reply_count: number;
    like_count: number;
    quote_count: number;
    bookmark_count?: number;
    impression_count?: number;
  };
  referenced_tweets?: { type: "quoted" | "replied_to" | "retweeted"; id: string }[];
  attachments?: { media_keys?: string[] };
}
interface XUser {
  id: string;
  name: string;
  username: string;
  profile_image_url?: string;
  verified?: boolean;
  verified_type?: string;
}
interface XMedia {
  media_key: string;
  type: "photo" | "video" | "animated_gif";
  url?: string;
  preview_image_url?: string;
  width?: number;
  height?: number;
  alt_text?: string;
  duration_ms?: number;
  variants?: { bit_rate?: number; content_type: string; url: string }[];
}
interface XIncludes {
  users?: XUser[];
  media?: XMedia[];
  tweets?: XTweet[];
}
interface XResponse<T> {
  data?: T;
  includes?: XIncludes;
  errors?: { title?: string; detail?: string; type?: string }[];
  meta?: { result_count?: number; next_token?: string };
}

const BASE = "https://api.x.com/2";
const PARAMS = new URLSearchParams({
  expansions: "author_id,attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id,in_reply_to_user_id",
  "tweet.fields": "created_at,public_metrics,entities,conversation_id,in_reply_to_user_id,referenced_tweets,note_tweet,attachments,lang",
  "user.fields": "profile_image_url,verified,verified_type,name,username",
  "media.fields": "url,preview_image_url,variants,width,height,alt_text,type,duration_ms",
});

function verifiedOf(u?: XUser): VerifiedType {
  if (!u) return "none";
  if (u.verified_type === "business") return "business";
  if (u.verified_type === "government") return "government";
  return u.verified || u.verified_type === "blue" ? "blue" : "none";
}

function toRaw(e: XEntities | undefined): RawEntity[] {
  // X API v2 entity offsets are code-point based, end exclusive.
  if (!e) return [];
  const out: RawEntity[] = [];
  for (const h of e.hashtags ?? []) out.push({ type: "hashtag", start: h.start, end: h.end, display: `#${h.tag}`, href: `https://x.com/hashtag/${encodeURIComponent(h.tag)}` });
  for (const c of e.cashtags ?? []) out.push({ type: "cashtag", start: c.start, end: c.end, display: `$${c.tag}`, href: `https://x.com/search?q=%24${encodeURIComponent(c.tag)}` });
  for (const m of e.mentions ?? []) out.push({ type: "mention", start: m.start, end: m.end, display: `@${m.username}`, href: `https://x.com/${m.username}` });
  for (const u of e.urls ?? [])
    out.push(
      u.media_key || /\/(photo|video)\/\d$/.test(u.expanded_url)
        ? { type: "media", start: u.start, end: u.end, display: "", href: u.url }
        : { type: "url", start: u.start, end: u.end, display: u.display_url, href: u.expanded_url },
    );
  return out;
}

function mapMedia(m: XMedia): PostMedia {
  const best = (m.variants ?? []).filter((v) => v.content_type === "video/mp4").sort((a, b) => (b.bit_rate ?? 0) - (a.bit_rate ?? 0))[0];
  return {
    type: m.type === "photo" ? "photo" : m.type === "video" ? "video" : "gif",
    url: m.url ?? m.preview_image_url ?? "",
    videoUrl: best?.url,
    width: m.width ?? 1200,
    height: m.height ?? 675,
    alt: m.alt_text,
    durationMs: m.duration_ms,
  };
}

export function normalizeXApi(t: XTweet, inc: XIncludes, depth = 0): Post {
  const user = inc.users?.find((u) => u.id === t.author_id);
  const handle = user?.username ?? "i";
  const rawText = t.note_tweet?.text ?? t.text;
  const { text, entities } = normalizeText(rawText, toRaw(t.note_tweet?.entities ?? t.entities));
  const pm = t.public_metrics;
  const linkWithCard = (t.entities?.urls ?? []).find((u) => u.title && !u.media_key);
  const card: LinkCard | undefined = linkWithCard
    ? {
        url: linkWithCard.expanded_url,
        title: linkWithCard.title ?? "",
        description: linkWithCard.description,
        domain: new URL(linkWithCard.expanded_url).hostname.replace(/^www\./, ""),
        imageUrl: linkWithCard.images?.[0]?.url,
        size: "large",
      }
    : undefined;
  const post: Post = {
    id: t.id,
    url: postUrl(handle, t.id),
    author: {
      name: user?.name ?? handle,
      handle,
      avatarUrl: user?.profile_image_url?.replace(/_normal(\.\w+)$/, "_400x400$1"),
      verified: verifiedOf(user),
    },
    text,
    entities,
    createdAt: t.created_at,
    lang: t.lang,
    metrics: pm
      ? { replies: pm.reply_count, reposts: pm.retweet_count, quotes: pm.quote_count, likes: pm.like_count, bookmarks: pm.bookmark_count, views: pm.impression_count }
      : {},
    media: (t.attachments?.media_keys ?? [])
      .map((k) => inc.media?.find((m) => m.media_key === k))
      .filter((m): m is XMedia => !!m)
      .map(mapMedia),
    card,
    conversationId: t.conversation_id,
    source: "x-api",
    isCustom: false,
  };
  const quotedRef = t.referenced_tweets?.find((r) => r.type === "quoted");
  const quoted = quotedRef && inc.tweets?.find((x) => x.id === quotedRef.id);
  if (quoted && depth < 1) post.quoted = normalizeXApi(quoted, inc, depth + 1);
  const replied = t.referenced_tweets?.find((r) => r.type === "replied_to");
  if (replied) {
    const ru = inc.users?.find((u) => u.id === t.in_reply_to_user_id);
    post.replyTo = { id: replied.id, handle: ru?.username ?? "" };
  }
  return post;
}

async function call<T>(path: string, ctx: SourceContext): Promise<XResponse<T>> {
  let res: Response;
  try {
    res = await ctx.fetch(`${BASE}${path}`, { headers: { authorization: `Bearer ${ctx.xBearerToken}` }, signal: ctx.signal });
  } catch (e) {
    throw new SourceError(`X API unreachable: ${(e as Error).message}`, "x-api");
  }
  if (res.status === 401 || res.status === 403) throw new SourceError("X API rejected the bearer token (check it in Settings).", "x-api", res.status);
  if (res.status === 429) throw new SourceError("X API rate limit reached for your token.", "x-api", 429);
  if (!res.ok) throw new SourceError(`X API returned HTTP ${res.status}.`, "x-api", res.status);
  return (await res.json()) as XResponse<T>;
}

export const xApiSource: PostSource = {
  name: "x-api",
  available: (ctx) => !!ctx.xBearerToken,
  async getPost(id, ctx) {
    const r = await call<XTweet>(`/tweets/${id}?${PARAMS}`, ctx);
    if (!r.data) throw new SourceError(r.errors?.[0]?.detail ?? "Post not found.", "x-api", 404);
    return normalizeXApi(r.data, r.includes ?? {});
  },
  async getThread(id, ctx): Promise<Thread> {
    const first = await call<XTweet>(`/tweets/${id}?${PARAMS}`, ctx);
    if (!first.data) throw new SourceError("Post not found.", "x-api", 404);
    const t = first.data;
    const inc = first.includes ?? {};
    const author = inc.users?.find((u) => u.id === t.author_id)?.username;
    const conv = t.conversation_id ?? t.id;
    const all = new Map<string, Post>();
    all.set(t.id, normalizeXApi(t, inc));
    if (conv !== t.id) {
      const root = await call<XTweet>(`/tweets/${conv}?${PARAMS}`, ctx);
      if (root.data) all.set(root.data.id, normalizeXApi(root.data, root.includes ?? {}));
    }
    // Recent search covers the last 7 days on most plans; full-archive needs higher access.
    let complete = true;
    let note: string | undefined;
    let next: string | undefined;
    let pages = 0;
    do {
      const q = new URLSearchParams(PARAMS);
      q.set("query", `conversation_id:${conv} from:${author} to:${author}`);
      q.set("max_results", "100");
      if (next) q.set("next_token", next);
      try {
        const r = await call<XTweet[]>(`/tweets/search/recent?${q}`, ctx);
        for (const x of r.data ?? []) all.set(x.id, normalizeXApi(x, r.includes ?? {}));
        next = r.meta?.next_token;
      } catch (e) {
        complete = false;
        note = `Could not search the conversation (${(e as Error).message}).`;
        next = undefined;
      }
    } while (next && ++pages < 5);
    // Keep only the author's consecutive self-replies, ordered by reply chain.
    const posts = [...all.values()]
      .filter((p) => p.author.handle === author)
      .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    const chain: Post[] = [];
    for (const p of posts) {
      if (chain.length === 0 || p.replyTo?.id === chain[chain.length - 1].id) chain.push(p);
    }
    if (!all.has(conv)) {
      complete = false;
      note ??= "The first post of this thread is older than the search window of your X API plan.";
    }
    for (const p of chain) p.conversationId = conv;
    return { posts: chain, complete, note };
  },
};
