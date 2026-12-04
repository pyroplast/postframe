import { fetchThread } from "@/lib/sources";
import { jsonError, serverSourceContext } from "@/lib/server/source-context";

export async function GET(req: Request) {
  const ref = new URL(req.url).searchParams.get("url") ?? new URL(req.url).searchParams.get("id");
  if (!ref) return jsonError("Missing ?url= or ?id=");
  try {
    return Response.json(await fetchThread(ref, serverSourceContext(req)));
  } catch (e) {
    return jsonError((e as Error).message, 502);
  }
}
