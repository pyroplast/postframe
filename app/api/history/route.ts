import { z } from "zod";
import { addHistory, deleteHistory, listHistory } from "@/lib/server/history";
import { jsonError } from "@/lib/server/source-context";

const entry = z.object({
  kind: z.enum(["image", "carousel", "pdf", "video", "zip"]),
  format: z.string().max(10),
  filename: z.string().max(200),
  postId: z.string().max(80),
  postUrl: z.string().max(300).default(""),
  handle: z.string().max(60),
  isCustom: z.boolean().default(false),
});

export function GET() {
  return Response.json({ items: listHistory().map((h) => ({ ...h, hasFile: !!h.storageKey, storageKey: undefined })) }, { headers: { "cache-control": "no-store" } });
}

/** Records an export made in the browser (metadata only, no file). */
export async function POST(req: Request) {
  const r = entry.safeParse(await req.json().catch(() => null));
  if (!r.success) return jsonError("Invalid history entry.");
  return Response.json({ id: addHistory({ ...r.data, source: "browser" }) });
}

export async function DELETE(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return jsonError("Missing id.");
  return (await deleteHistory(id)) ? new Response(null, { status: 204 }) : jsonError("Not found.", 404);
}
