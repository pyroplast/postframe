import { existsSync } from "node:fs";
import { getDb } from "@/lib/db";
import { ffmpegPath } from "@/lib/video/server";

export const dynamic = "force-dynamic";

/** GET /api/health — liveness for Docker and uptime checks. No secrets, no auth. */
export async function GET() {
  let db = false;
  try {
    getDb();
    db = true;
  } catch {
    db = false;
  }
  let ffmpeg = false;
  try {
    ffmpeg = existsSync(ffmpegPath());
  } catch {
    ffmpeg = false;
  }
  return Response.json({ ok: db, db, ffmpeg }, { status: db ? 200 : 503, headers: { "cache-control": "no-store" } });
}
