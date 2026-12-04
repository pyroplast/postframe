import { getHistory } from "@/lib/server/history";
import { readOutput } from "@/lib/server/storage";
import { jsonError } from "@/lib/server/source-context";

const MIME: Record<string, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", html: "text/html", zip: "application/zip", pdf: "application/pdf", mp4: "video/mp4" };

export async function GET(_req: Request, ctx: RouteContext<"/api/history/[id]/file">) {
  const row = getHistory(Number((await ctx.params).id));
  if (!row?.storageKey) return jsonError("No stored file for this entry.", 404);
  const out = await readOutput(row.storageKey);
  if (out.url) return Response.redirect(out.url, 302);
  return new Response(out.data as BodyInit, { headers: { "content-type": MIME[row.format] ?? "application/octet-stream", "content-disposition": `attachment; filename="${row.filename}"` } });
}
