import type { LinkCard, Post, PostMedia, Thread, VerifiedType } from "@/lib/post/types";
import { postUrl } from "@/lib/post/types";
import { normalizeText, type RawEntity } from "./text";
import { SourceError, type PostSource, type SourceContext } from "./types";
import { TtlCache } from "./cache";

/* Minimal typings for the public syndication payload (only the fields we read). */
type Indices = [number, number];
interface SynUser {
  name: string;
  screen_name: string;
  profile_image_url_https?: string;
  verified?: boolean;
  is_blue_verified?: boolean;
  verified_type?: string;
}
interface SynEntities {
  hashtags?: { indices: Indices; text: string }[];
  urls?: { indices: Indices; display_url: string; expanded_url: string; url: string }[];
  user_mentions?: { indices: Indices; screen_name: string }[];
  symbols?: { indices: Indices; text: string }[];
  media?: { indices: Indices; url: string }[];
}
interface SynMedia {
  type: "photo" | "video" | "animated_gif";
  media_url_https: string;
  original_info?: { width: number; height: number };
  ext_alt_text?: string;
  indices?: Indices;
  url?: string;
  video_info?: {
    duration_millis?: number;
    variants: { bitrate?: number; content_type: string; url: string }[];
  };
}
interface SynCardValue {
  string_value?: string;
  image_value?: { url: string; width: number; height: number };
}
interface SynCard {
  name: string;
  url?: string;
  binding_values: Record<string, SynCardValue | undefined>;
}
interface SynTweetBase {
  id_str: string;
  text: string;
  lang?: string;
  created_at: string;
  display_text_range?: Indices;
  entities?: SynEntities;
  user: SynUser;
  favorite_count?: number;
  reply_count?: number;
  retweet_count?: number;
  conversation_count?: number;
  quote_count?: number;
  mediaDetails?: SynMedia[];
  quoted_tweet?: SynTweetBase;
  card?: SynCard;
  in_reply_to_screen_name?: string;
  in_reply_to_status_id_str?: string;
  parent?: SynTweetBase;
  note_tweet?: { id: string };
}
interface SynTweet extends SynTweetBase {
  __typename: "Tweet" | "TweetTombstone";
}

export function syndicationToken(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(6 ** 2).replace(/(0+|\.)/g, "");
}

const FEATURES = [
  "tfw_timeline_list:",
  "tfw_follower_count_sunset:true",
  "tfw_tweet_edit_backend:on",
  "tfw_refsrc_session:on",
  "tfw_fosnr_soft_interventions_enabled:on",
  "tfw_show_birdwatch_pivots_enabled:on",
  "tfw_show_business_verified_badge:on",
  "tfw_duplicate_scribes_to_settings:on",
  "tfw_use_profile_image_shape_enabled:on",
  "tfw_show_blue_verified_badge:on",
  "tfw_legacy_timeline_sunset:true",
  "tfw_show_gov_verified_badge:on",
  "tfw_show_business_affiliate_badge:on",
  "tfw_tweet_edit_frontend:on",
].join(";");

export function syndicationUrl(id: string): string {
  const u = new URL("https://cdn.syndication.twimg.com/tweet-result");
  u.searchParams.set("id", id);
  u.searchParams.set("lang", "en");
  u.searchParams.set("features", FEATURES);
  u.searchParams.set("token", syndicationToken(id));
  return u.toString();
}

function verifiedOf(u: SynUser): VerifiedType {
  if (u.verified_type === "Business") return "business";
  if (u.verified_type === "Government") return "government";
  if (u.is_blue_verified || u.verified) return "blue";
  return "none";
}

function biggerAvatar(url?: string): string | undefined {
  return url?.replace(/_normal(\.\w+)$/, "_400x400$1");
}

function bestMp4(variants: { bitrate?: number; content_type: string; url: string }[]): string | undefined {
  return variants
    .filter((v) => v.content_type === "video/mp4")
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]?.url;
}

function mapMedia(m: SynMedia): PostMedia {
  const w = m.original_info?.width ?? 1200;
  const h = m.original_info?.height ?? 675;
  if (m.type === "photo") return { type: "photo", url: m.media_url_https, width: w, height: h, alt: m.ext_alt_text };
  return {
    type: m.type === "video" ? "video" : "gif",
    url: m.media_url_https,
    videoUrl: m.video_info ? bestMp4(m.video_info.variants) : undefined,
    width: w,
    height: h,
    alt: m.ext_alt_text,
    durationMs: m.video_info?.duration_millis,
  };
}

function mapCard(c: SynCard | undefined, fallbackUrl?: string): LinkCard | undefined {
  if (!c) return undefined;
  const b = c.binding_values;
  const title = b.title?.string_value;
  if (!title) return undefined; // polls and app cards are not rendered
  const large = c.name.includes("large");
  const img =
    (large ? b.summary_photo_image_large ?? b.photo_image_full_size_large : undefined) ??
    b.thumbnail_image_large ??
    b.thumbnail_image;
  return {
    url: b.card_url?.string_value ?? c.url ?? fallbackUrl ?? "",
    title,
    description: b.description?.string_value,
    domain: b.vanity_url?.string_value ?? b.domain?.string_value,
    imageUrl: img?.image_value?.url,
    size: large ? "large" : "small",
  };
}

function rawEntities(e: SynEntities | undefined): RawEntity[] {
  if (!e) return [];
  const out: RawEntity[] = [];
  for (const h of e.hashtags ?? [])
    out.push({ type: "hashtag", start: h.indices[0], end: h.indices[1], display: `#${h.text}`, href: `https://x.com/hashtag/${encodeURIComponent(h.text)}` });
  for (const s of e.symbols ?? [])
    out.push({ type: "cashtag", start: s.indices[0], end: s.indices[1], display: `$${s.text}`, href: `https://x.com/search?q=%24${encodeURIComponent(s.text)}` });
  for (const m of e.user_mentions ?? [])
    out.push({ type: "mention", start: m.indices[0], end: m.indices[1], display: `@${m.screen_name}`, href: `https://x.com/${m.screen_name}` });
  for (const u of e.urls ?? [])
    out.push({ type: "url", start: u.indices[0], end: u.indices[1], display: u.display_url, href: u.expanded_url });
  for (const m of e.media ?? []) out.push({ type: "media", start: m.indices[0], end: m.indices[1], display: "", href: m.url });
  return out;
}

export function normalizeSyndication(t: SynTweetBase): Post {
  const ents = rawEntities(t.entities);
  // Media links sometimes live only in mediaDetails.
  for (const m of t.mediaDetails ?? []) {
    if (m.indices && !ents.some((e) => e.start === m.indices![0])) {
      ents.push({ type: "media", start: m.indices[0], end: m.indices[1], display: "", href: m.url ?? "" });
    }
  }
  // When a link card exists, drop the trailing card URL from the text like X does.
  const card = mapCard(t.card);
  const range = t.display_text_range;
  const { text, entities } = normalizeText(t.text, ents, range);
  const handle = t.user.screen_name;
  const post: Post = {
    id: t.id_str,
    url: postUrl(handle, t.id_str),
    author: { name: t.user.name, handle, avatarUrl: biggerAvatar(t.user.profile_image_url_https), verified: verifiedOf(t.user) },
    text,
    entities,
    createdAt: new Date(t.created_at).toISOString(),
    lang: t.lang,
    metrics: {
      likes: t.favorite_count,
      replies: t.reply_count ?? t.conversation_count,
      reposts: t.retweet_count,
      quotes: t.quote_count,
    },
    media: (t.mediaDetails ?? []).map(mapMedia),
    card,
    source: "syndication",
    isCustom: false,
  };
  if (t.quoted_tweet) post.quoted = normalizeSyndication(t.quoted_tweet);
  if (t.in_reply_to_screen_name) post.replyTo = { handle: t.in_reply_to_screen_name, id: t.in_reply_to_status_id_str };
  if (t.note_tweet) post.truncated = true;
  return post;
}

const cache = new TtlCache<SynTweet>(10 * 60 * 1000, 500);

export async function fetchSyndicationRaw(id: string, ctx: SourceContext): Promise<SynTweet> {
  const hit = cache.get(id);
  if (hit) return hit;
  let res: Response;
  try {
    res = await ctx.fetch(syndicationUrl(id), { signal: ctx.signal, headers: { accept: "application/json" } });
  } catch (e) {
    throw new SourceError(`Syndication endpoint unreachable: ${(e as Error).message}`, "syndication");
  }
  if (res.status === 404) throw new SourceError("Post not found (it may be deleted, private or age-restricted).", "syndication", 404);
  if (!res.ok) throw new SourceError(`Syndication endpoint returned HTTP ${res.status}.`, "syndication", res.status);
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("json")) throw new SourceError("Syndication endpoint returned a non-JSON response.", "syndication", res.status);
  const data = (await res.json()) as Partial<SynTweet>;
  if (!data || Object.keys(data).length === 0) throw new SourceError("Post not found.", "syndication", 404);
  if (data.__typename === "TweetTombstone")
    throw new SourceError("This post is unavailable (deleted, protected, or restricted by X).", "syndication", 410);
  const tweet = data as SynTweet;
  cache.set(id, tweet);
  return tweet;
}

export function clearSyndicationCache(): void {
  cache.clear();
}

const MAX_THREAD = 50;

export const syndicationSource: PostSource = {
  name: "syndication",
  available: () => true,
  async getPost(id, ctx) {
    return normalizeSyndication(await fetchSyndicationRaw(id, ctx));
  },
  /**
   * Syndication only exposes the parent of a reply, so we walk up the chain while the
   * parent has the same author. Posts after the given one cannot be discovered.
   */
  async getThread(id, ctx): Promise<Thread> {
    const start = await fetchSyndicationRaw(id, ctx);
    const author = start.user.screen_name.toLowerCase();
    const chain: Post[] = [normalizeSyndication(start)];
    let cur: SynTweetBase = start;
    let reachedRoot = false;
    let note: string | undefined;
    while (chain.length < MAX_THREAD) {
      const parentId = cur.in_reply_to_status_id_str ?? cur.parent?.id_str;
      if (!parentId) {
        reachedRoot = true;
        break;
      }
      const parentHandle = (cur.in_reply_to_screen_name ?? cur.parent?.user.screen_name ?? "").toLowerCase();
      if (parentHandle && parentHandle !== author) {
        reachedRoot = true; // thread starts as a reply to someone else
        break;
      }
      try {
        const parent = await fetchSyndicationRaw(parentId, ctx);
        if (parent.user.screen_name.toLowerCase() !== author) {
          reachedRoot = true;
          break;
        }
        chain.unshift(normalizeSyndication(parent));
        cur = parent;
      } catch (e) {
        note = `Stopped at a post that could not be loaded (${(e as Error).message}).`;
        break;
      }
    }
    const posts = chain;
    const conversationId = posts[0].id;
    for (const p of posts) p.conversationId = conversationId;
    return {
      posts,
      complete: false,
      note:
        note ??
        (reachedRoot
          ? "Loaded the thread up to this post. Without an X API token, later replies can't be discovered: paste the URL of the last post to get the full thread."
          : `Stopped after ${MAX_THREAD} posts.`),
    };
  },
};
