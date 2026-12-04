import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";
import type { RenderExtras } from "@/lib/render/render-svg";
import type { CarouselPlan } from "@/lib/ai/tasks";
import { applyDetectedEntities } from "@/lib/sources/text";
import { exportMeta, type ExportMeta } from "@/lib/render/metadata";

/** One rendered page of a carousel/PDF: a main post, optional extra posts stacked below, or a title/end card. */
export interface Slide {
  post: Post;
  extraPosts?: Post[];
  titleSlide?: { title: string; subtitle?: string };
}

export interface SlideOptions {
  title?: { title: string; subtitle?: string };
  summary?: string;
}

const END_TITLE = "In short";

function bookends(posts: Post[], body: Slide[], o: SlideOptions): Slide[] {
  const first = posts[0];
  const last = posts[posts.length - 1];
  return [
    ...(o.title?.title.trim() ? [{ post: first, titleSlide: { title: o.title.title.trim(), subtitle: o.title.subtitle?.trim() || undefined } }] : []),
    ...body,
    ...(o.summary?.trim() ? [{ post: last, titleSlide: { title: END_TITLE, subtitle: o.summary.trim() } }] : []),
  ];
}

/** Default plan without AI: one post per slide (the renderer shrinks text to fit). */
export function slidesFromPosts(posts: Post[], o: SlideOptions = {}): Slide[] {
  return bookends(posts, posts.map((post) => ({ post })), o);
}

/**
 * Applies an AI carousel plan. Each plan item becomes a copy of its post with the
 * planned text; media stay on the first piece of a post, quotes and link cards on the last.
 */
export function slidesFromPlan(posts: Post[], plan: CarouselPlan, o: SlideOptions = {}): Slide[] {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const pieces = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const s of plan.slides) for (const it of s.items) counts.set(it.postId, (counts.get(it.postId) ?? 0) + 1);
  const body: Slide[] = plan.slides.map((s) => {
    const items = s.items.flatMap((it) => {
      const orig = byId.get(it.postId);
      if (!orig) return [];
      const n = (pieces.get(it.postId) ?? 0) + 1;
      pieces.set(it.postId, n);
      const total = counts.get(it.postId) ?? 1;
      const { text, entities } = applyDetectedEntities(it.text);
      const piece: Post = {
        ...orig,
        text,
        entities,
        media: n === 1 ? orig.media : [],
        quoted: n === total ? orig.quoted : undefined,
        card: n === total ? orig.card : undefined,
      };
      return [piece];
    });
    return { post: items[0], extraPosts: items.length > 1 ? items.slice(1) : undefined };
  });
  return bookends(
    posts,
    body.filter((b) => b.post),
    { title: o.title ?? plan.title, summary: o.summary ?? plan.summary },
  );
}

/** Adds "n of N" numbering to every slide. */
export function numbered(slides: Slide[], showNumbers = true): { post: Post; extras: RenderExtras }[] {
  return slides.map((s, i) => ({
    post: s.post,
    extras: {
      ...(s.extraPosts ? { extraPosts: s.extraPosts } : {}),
      ...(s.titleSlide ? { titleSlide: s.titleSlide } : {}),
      ...(showNumbers && slides.length > 1 ? { slide: { index: i + 1, total: slides.length } } : {}),
    },
  }));
}

/** Carousels need a fixed size; "auto" becomes Instagram portrait. */
export function carouselStyle(style: StyleOptions): StyleOptions {
  return style.size.preset === "auto" ? { ...style, size: { preset: "ig-portrait", width: 1080, height: 1350 } } : style;
}

/** One tall image always uses automatic height. */
export function tallStyle(style: StyleOptions): StyleOptions {
  return { ...style, size: { ...style.size, preset: "auto", height: 0 } };
}

export function threadMeta(posts: Post[]): ExportMeta {
  const m = exportMeta(posts[0]);
  const custom = posts.some((p) => p.isCustom);
  return {
    ...m,
    title: `Thread by ${posts[0].author.name} (@${posts[0].author.handle}), ${posts.length} posts`,
    custom,
    comment: custom
      ? "Contains custom posts typed by the user, not real screenshots. Rendered with PostFrame."
      : `Original thread: ${posts[0].url} — Rendered with PostFrame. Posts: ${posts.map((p) => p.url).join(" ")}`,
  };
}

export function threadFilename(posts: Post[], kind: string, ext: string): string {
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "post";
  return `postframe_${safe(posts[0].author.handle)}_${safe(posts[0].id)}_${kind}.${ext}`;
}
