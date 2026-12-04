import type { Post } from "@/lib/post/types";
import { postUrl } from "@/lib/post/types";
import { decodeHtml, applyDetectedEntities } from "./text";
import { SourceError, type PostSource } from "./types";

interface OEmbed {
  html: string;
  author_name: string;
  author_url: string;
  url: string;
}

/** Extracts the post text, author and date from the blockquote oEmbed returns. Text only. */
export function parseOEmbed(o: OEmbed, id: string): Post {
  const pMatch = o.html.match(/<p[^>]*>([\s\S]*?)<\/p>/);
  const inner = (pMatch?.[1] ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<a [^>]*>(pic\.(twitter|x)\.com\/[^<]+)<\/a>/gi, "")
    .replace(/<a [^>]*>([^<]*)<\/a>/gi, "$1")
    .replace(/<[^>]+>/g, "");
  const handle = o.author_url.split("/").filter(Boolean).pop() ?? "i";
  const dateMatch = o.html.match(/<a [^>]*>([A-Z][a-z]+ \d{1,2}, \d{4})<\/a><\/blockquote>/);
  const created = dateMatch ? new Date(`${dateMatch[1]} 12:00:00 UTC`) : new Date(0);
  const { text, entities } = applyDetectedEntities(decodeHtml(inner).trim());
  return {
    id,
    url: postUrl(handle, id),
    author: { name: o.author_name, handle, verified: "none" },
    text,
    entities,
    createdAt: created.toISOString(),
    metrics: {},
    media: [],
    source: "oembed",
    isCustom: false,
  };
}

export const oembedSource: PostSource = {
  name: "oembed",
  available: () => true,
  async getPost(id, ctx) {
    const u = `https://publish.twitter.com/oembed?omit_script=1&dnt=true&url=${encodeURIComponent(`https://twitter.com/i/status/${id}`)}`;
    let res: Response;
    try {
      res = await ctx.fetch(u, { signal: ctx.signal });
    } catch (e) {
      throw new SourceError(`oEmbed unreachable: ${(e as Error).message}`, "oembed");
    }
    if (!res.ok) throw new SourceError(`oEmbed returned HTTP ${res.status}.`, "oembed", res.status);
    return parseOEmbed((await res.json()) as OEmbed, id);
  },
};
