import { z } from "zod";
import { listServerPresets, replacePresets } from "@/lib/server/presets";
import { jsonError } from "@/lib/server/source-context";

export function GET() {
  return Response.json({ presets: listServerPresets() });
}

/** The browser keeps the source of truth and syncs its full list here, so the API can use ?preset=. */
export async function PUT(req: Request) {
  const r = z.object({ presets: z.array(z.object({ name: z.string().min(1).max(80), style: z.unknown() })).max(200), defaultName: z.string().optional() }).safeParse(await req.json().catch(() => null));
  if (!r.success) return jsonError("Invalid presets.");
  return Response.json({ saved: replacePresets(r.data.presets, r.data.defaultName) });
}
