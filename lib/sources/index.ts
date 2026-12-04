import type { Post, Thread } from "@/lib/post/types";
import { syndicationSource } from "./syndication";
import { xApiSource } from "./xapi";
import { oembedSource } from "./oembed";
import { parsePostRef } from "./parse-input";
import { SourceError, type PostSource, type SourceContext } from "./types";

export { parsePostRef, parseManyRefs } from "./parse-input";
export { buildCustomPost, customPostSchema } from "./manual";
export { SourceError } from "./types";
export type { SourceContext, PostSource } from "./types";

export const SOURCES: PostSource[] = [syndicationSource, xApiSource, oembedSource];

export interface FetchResult {
  post: Post;
  /** Problems with sources that were tried before the one that worked. */
  warnings: string[];
}

function resolveId(refOrId: string): string {
  const ref = parsePostRef(refOrId);
  if (!ref) throw new SourceError(`Not a post URL or ID: "${refOrId.slice(0, 80)}"`, "manual", 400, true);
  return ref.id;
}

/** Fetches a post, falling back syndication → X API (if token) → oEmbed. */
export async function fetchPost(refOrId: string, ctx: SourceContext): Promise<FetchResult> {
  const id = resolveId(refOrId);
  const warnings: string[] = [];
  let lastErr: SourceError | undefined;
  for (const src of SOURCES) {
    if (!src.available(ctx)) continue;
    try {
      const post = await src.getPost(id, ctx);
      // Long posts are truncated by syndication: upgrade through the X API when possible.
      if (post.truncated && src.name === "syndication" && xApiSource.available(ctx)) {
        try {
          return { post: await xApiSource.getPost(id, ctx), warnings };
        } catch (e) {
          warnings.push(`X API: ${(e as Error).message}`);
        }
      }
      if (post.truncated) warnings.push("This is a long post; only its first part is available without an X API token.");
      if (src.name === "oembed") warnings.push("Loaded text only (oEmbed fallback): media and metrics are unavailable.");
      return { post, warnings };
    } catch (e) {
      const err = e instanceof SourceError ? e : new SourceError((e as Error).message, src.name);
      warnings.push(`${src.name}: ${err.message}`);
      lastErr = err;
      if (err.fatal) break;
    }
  }
  throw new SourceError(
    `Could not load this post. ${lastErr?.message ?? ""} You can still type it in manually (custom post).`.trim(),
    lastErr?.source ?? "syndication",
    lastErr?.status,
  );
}

/** Gathers the author's consecutive self-replies around the given post. */
export async function fetchThread(refOrId: string, ctx: SourceContext): Promise<Thread> {
  const id = resolveId(refOrId);
  if (xApiSource.available(ctx) && xApiSource.getThread) {
    try {
      return await xApiSource.getThread(id, ctx);
    } catch (e) {
      const t = await syndicationSource.getThread!(id, ctx);
      return { ...t, note: `X API failed (${(e as Error).message}). ${t.note ?? ""}`.trim() };
    }
  }
  return syndicationSource.getThread!(id, ctx);
}
