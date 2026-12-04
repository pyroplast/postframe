import { fetchPost, SourceError } from "@/lib/sources";
import { jsonError, serverSourceContext } from "@/lib/server/source-context";

export async function GET(req: Request) {
  const ref = new URL(req.url).searchParams.get("url") ?? new URL(req.url).searchParams.get("id");
  if (!ref) return jsonError("Missing ?url= or ?id=");
  try {
    const result = await fetchPost(ref, serverSourceContext(req));
    return Response.json(result, { headers: { "cache-control": "public, max-age=600" } });
  } catch (e) {
    const status = e instanceof SourceError && e.status && e.status >= 400 && e.status < 500 ? e.status : 502;
    return jsonError((e as Error).message, status);
  }
}
