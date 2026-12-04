import { z } from "zod";
import type { Post } from "@/lib/post/types";
import { fetchThread } from "@/lib/sources";
import { serverSourceContext } from "@/lib/server/source-context";
import { apiError, v1 } from "@/lib/server/api";
import { apiStyle } from "@/lib/server/presets";
import { renderThread } from "@/lib/server/thread-render";
import { fileResponse, styleRefSchema } from "@/lib/server/v1-common";

const body = styleRefSchema.extend({
  url: z.string().max(500).optional(),
  id: z.string().max(40).optional(),
  posts: z.array(z.custom<Post>((v) => typeof v === "object" && v !== null && "id" in v && "text" in v)).max(60).optional(),
  output: z.enum(["tall", "images", "carousel", "pdf"]).default("carousel"),
  title: z.string().max(200).optional(),
  subtitle: z.string().max(300).optional(),
  summary: z.string().max(600).optional(),
  numbers: z.boolean().default(true),
});

/** POST /api/v1/thread — { url | id | posts, output: tall|images|carousel|pdf, preset?, style?, size?, title?, summary? } */
export const POST = v1(async (req) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(`Invalid body: ${parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ")}`);
  const b = parsed.data;
  let posts = b.posts;
  if (!posts?.length) {
    const ref = b.url ?? b.id;
    if (!ref) return apiError("Give `url`, `id` or `posts`.");
    posts = (await fetchThread(ref, serverSourceContext(req))).posts;
  }
  const out = await renderThread(posts, apiStyle(b), b.output, b);
  const kind = b.output === "tall" ? "image" : b.output === "images" ? "zip" : b.output;
  return fileResponse(posts[0], kind, out.mime.split("/")[1], out.data, out.mime, out.filename);
});
