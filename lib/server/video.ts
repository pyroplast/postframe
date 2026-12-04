import "server-only";
import { z } from "zod";
import type { Post } from "@/lib/post/types";
import { resolveStyle } from "@/lib/render/options";
import { videoOptionsSchema } from "@/lib/video/options";
import { audioExt, buildPostVideoJob, buildSlideshowJob, type EmbedInput } from "@/lib/video/build";
import { probeMedia, runVideoJob, serverFrameRenderer } from "@/lib/video/server";
import { isAllowedMediaUrl } from "./media-allowlist";
import { postInputSchema, resolvePostInput } from "./render-request";
import type { SourceContext } from "@/lib/sources/types";
import { fetchThread } from "@/lib/sources";

const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const MAX_MUSIC_BYTES = 20 * 1024 * 1024;

const cueSchema = z.object({ start: z.number().min(0), end: z.number().min(0), text: z.string().max(500) });

export const videoRequestSchema = postInputSchema.extend({
  kind: z.enum(["post", "thread"]).default("post"),
  /** Thread slideshow: explicit posts (ordered), or a thread URL in `url`. */
  posts: z.array(z.custom<Post>((v) => typeof v === "object" && v !== null && "id" in v)).max(60).optional(),
  style: z.unknown().optional(),
  options: videoOptionsSchema.default(videoOptionsSchema.parse({})),
  cues: z.array(cueSchema).max(2000).optional(),
  title: z.string().max(200).optional(),
  subtitle: z.string().max(300).optional(),
  summary: z.string().max(600).optional(),
});
export type VideoRequest = z.infer<typeof videoRequestSchema>;

/** Downloads an allowlisted X media file (post videos) with a size cap. */
export async function fetchMediaBytes(raw: string, max = MAX_VIDEO_BYTES, signal?: AbortSignal): Promise<Uint8Array> {
  const url = isAllowedMediaUrl(raw);
  if (!url) throw new Error("That media URL is not on the X media allowlist.");
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`Could not download the post video (HTTP ${r.status}).`);
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > max) throw new Error("The post video is too large.");
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.byteLength > max) throw new Error("The post video is too large.");
  return buf;
}

export async function embedFor(post: Post, signal?: AbortSignal): Promise<EmbedInput | undefined> {
  const m = post.media.find((x) => (x.type === "video" || x.type === "gif") && x.videoUrl);
  if (!m?.videoUrl) return undefined;
  const data = await fetchMediaBytes(m.videoUrl, MAX_VIDEO_BYTES, signal);
  const p = await probeMedia(data);
  return { data, hasAudio: p.hasAudio && m.type === "video", width: p.width ?? m.width, height: p.height ?? m.height };
}

/** Renders a post or thread video on the server. Returns the MP4 bytes and a file name. */
export async function renderVideoRequest(req: VideoRequest, ctx: SourceContext, music?: File, signal?: AbortSignal): Promise<{ mp4: Uint8Array; post: Post }> {
  if (music && music.size > MAX_MUSIC_BYTES) throw new Error("Music file is too large (max 20 MB).");
  const style = resolveStyle(req.style);
  const musicIn = music ? { data: new Uint8Array(await music.arrayBuffer()), ext: audioExt(music.name, music.type) } : undefined;
  const r = serverFrameRenderer();
  if (req.kind === "thread") {
    let posts = req.posts;
    if (!posts?.length) {
      const ref = req.url ?? req.id;
      if (!ref) throw new Error("Give `posts` or a thread `url`.");
      posts = (await fetchThread(ref, ctx)).posts;
    }
    const job = await buildSlideshowJob(posts, style, req.options, r, {
      title: req.title ? { title: req.title, subtitle: req.subtitle } : undefined,
      summary: req.summary,
      music: musicIn,
    });
    return { mp4: await runVideoJob(job, { signal }), post: posts[0] };
  }
  const { post } = await resolvePostInput(req, ctx);
  const embed = req.options.includeVideo ? await embedFor(post, signal).catch(() => undefined) : undefined;
  const job = await buildPostVideoJob(post, style, req.options, r, { embed, music: musicIn, cues: req.cues });
  return { mp4: await runVideoJob(job, { signal }), post };
}
