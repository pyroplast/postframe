import { fetchPost } from "@/lib/sources";
import { serverSourceContext } from "@/lib/server/source-context";
import { v1 } from "@/lib/server/api";

/** GET /api/v1/post/{postId} — the normalized post as JSON (post ID or URL-encoded post URL). */
export const GET = v1<RouteContext<"/api/v1/post/[postId]">>(async (req, ctx) => {
  const { postId } = await ctx.params;
  const r = await fetchPost(decodeURIComponent(postId), serverSourceContext(req));
  return Response.json(r);
});
