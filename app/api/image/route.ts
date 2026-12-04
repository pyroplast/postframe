import { fetchImageSafely } from "@/lib/server/safe-fetch";
import { jsonError } from "@/lib/server/source-context";

/** Fetches a user-supplied background/logo image URL (https, no private hosts). */
export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get("url");
  if (!url) return jsonError("Missing ?url=");
  try {
    const { bytes, type } = await fetchImageSafely(url);
    return new Response(bytes as BodyInit, { headers: { "content-type": type, "cache-control": "public, max-age=3600" } });
  } catch (e) {
    return jsonError((e as Error).message, 400);
  }
}
