import { emojiSvgForKey } from "@/lib/render/server";

export async function GET(_req: Request, ctx: RouteContext<"/api/emoji/[key]">) {
  const { key } = await ctx.params;
  if (!/^[0-9a-f-]{1,80}$/.test(key)) return new Response("Bad key", { status: 400 });
  const svg = await emojiSvgForKey(key);
  if (!svg) return new Response("Not found", { status: 404 });
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable" } });
}
