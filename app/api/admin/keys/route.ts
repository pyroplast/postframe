import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/server/api-keys";
import { jsonError } from "@/lib/server/source-context";

/** API key management from Settings. Disabled unless ADMIN_TOKEN is set; send it as `x-admin-token`. */
function admin(req: Request): Response | null {
  const want = process.env.ADMIN_TOKEN;
  if (!want) return jsonError("Set ADMIN_TOKEN in .env to manage API keys from the browser, or use `npm run api-key`.", 403);
  const got = req.headers.get("x-admin-token") ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return jsonError("Wrong admin token.", 401);
  return null;
}

export function GET(req: Request) {
  return admin(req) ?? Response.json({ keys: listApiKeys() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const denied = admin(req);
  if (denied) return denied;
  const r = z.object({ name: z.string().min(1).max(80) }).safeParse(await req.json().catch(() => null));
  if (!r.success) return jsonError("Give the key a name.");
  return Response.json(createApiKey(r.data.name), { headers: { "cache-control": "no-store" } });
}

export async function DELETE(req: Request) {
  const denied = admin(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  return revokeApiKey(id) ? new Response(null, { status: 204 }) : jsonError("Not found or already revoked.", 404);
}
