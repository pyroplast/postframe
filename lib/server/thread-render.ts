import "server-only";
import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";
import { rasterize, renderPostToFile, serverEnv } from "@/lib/render/server";
import { addPngMetadata, exportMeta } from "@/lib/render/metadata";
import { renderSvg } from "@/lib/render/render-svg";
import { carouselStyle, numbered, slidesFromPosts, tallStyle, threadFilename, threadMeta } from "@/lib/thread/compose";
import { buildPdf, buildZip } from "@/lib/thread/package";

export type ThreadOutput = "tall" | "images" | "carousel" | "pdf";

export async function renderThread(posts: Post[], style: StyleOptions, output: ThreadOutput, o: { title?: string; subtitle?: string; summary?: string; numbers?: boolean } = {}): Promise<{ data: Uint8Array; mime: string; filename: string }> {
  if (!posts.length) throw new Error("The thread has no posts.");
  const meta = threadMeta(posts);
  if (output === "tall") {
    const st = tallStyle(style);
    const svg = await renderSvg(posts[0], st, serverEnv, { extraPosts: posts.slice(1) });
    return { data: addPngMetadata(rasterize(svg, st.scale), meta), mime: "image/png", filename: threadFilename(posts, "thread", "png") };
  }
  if (output === "images") {
    const files = [];
    for (const [i, p] of posts.entries()) files.push({ name: `${String(i + 1).padStart(2, "0")}_${p.id}.png`, data: (await renderPostToFile(p, style, "png")).body });
    return { data: await buildZip(files, meta), mime: "application/zip", filename: threadFilename(posts, "images", "zip") };
  }
  const st = carouselStyle(style);
  const slides = numbered(slidesFromPosts(posts, { title: o.title ? { title: o.title, subtitle: o.subtitle } : undefined, summary: o.summary }), o.numbers ?? true);
  const pages = [];
  for (const s of slides) {
    const svg = await renderSvg(s.post, st, serverEnv, s.extras);
    pages.push({ png: addPngMetadata(rasterize(svg, st.scale), exportMeta(s.post)), width: svg.width, height: svg.height });
  }
  if (output === "pdf") return { data: await buildPdf(pages, meta), mime: "application/pdf", filename: threadFilename(posts, "carousel", "pdf") };
  const files = pages.map((p, i) => ({ name: `slide-${String(i + 1).padStart(2, "0")}.png`, data: p.png }));
  return { data: await buildZip(files, meta), mime: "application/zip", filename: threadFilename(posts, "carousel", "zip") };
}
