import { z } from "zod";
import { jsonError } from "@/lib/server/source-context";
import { fetchMediaBytes } from "@/lib/server/video";
import { extractAudio } from "@/lib/video/server";

export const maxDuration = 120;

/** Extracts a small mono MP3 from a post video (for transcription). Body: { url } of an X video. */
export async function POST(req: Request) {
  const body = z.object({ url: z.string().url() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return jsonError("Send { url } of the post video.");
  try {
    const audio = await extractAudio(await fetchMediaBytes(body.data.url, undefined, req.signal));
    return new Response(audio as BodyInit, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
