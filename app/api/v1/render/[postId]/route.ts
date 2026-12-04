import { renderPostToFile, type ImageFormat } from "@/lib/render/server";
import { fetchPost } from "@/lib/sources";
import { serverSourceContext } from "@/lib/server/source-context";
import { apiError, v1 } from "@/lib/server/api";
import { apiStyle } from "@/lib/server/presets";
import { FORMATS, fileResponse } from "@/lib/server/v1-common";

/** GET /api/v1/render/{postId}?preset=&format=png&size=1080x1350&theme=dark&scale=2 */
export const GET = v1<RouteContext<"/api/v1/render/[postId]">>(async (req, ctx) => {
  const { postId } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const format = (q.get("format") ?? "png") as ImageFormat;
  if (!FORMATS.includes(format)) return apiError(`format must be one of ${FORMATS.join(", ")}.`);
  const scale = q.get("scale") ? Number(q.get("scale")) : null;
  if (scale != null && ![1, 2, 3].includes(scale)) return apiError("scale must be 1, 2 or 3.");
  const style = apiStyle({ preset: q.get("preset"), size: q.get("size"), theme: q.get("theme"), scale });
  const { post } = await fetchPost(decodeURIComponent(postId), serverSourceContext(req));
  const file = await renderPostToFile(post, style, format, {}, q.get("alt") ?? "");
  return fileResponse(post, "image", format, file.body, file.mime);
});
