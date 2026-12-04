import { connectorRef, resolveConnector, aiErrorResponse } from "@/lib/server/ai-relay";
import { transcribe } from "@/lib/ai/transcribe";
import { jsonError } from "@/lib/server/source-context";

export const maxDuration = 300;

/**
 * Stateless transcription relay. Multipart: `connector` (JSON) or `connectorId`, and `audio` (file).
 * The key in `connector` is used for this request only and is never stored or logged.
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("Send multipart/form-data with `audio` and `connector` or `connectorId`.");
  }
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) return jsonError("Missing `audio` file.");
  if (audio.size > 25 * 1024 * 1024) return jsonError("Audio is too large (max 25 MB).");
  try {
    const raw = form.get("connector");
    const ref = connectorRef.parse({ connector: raw ? JSON.parse(String(raw)) : undefined, connectorId: form.get("connectorId") ?? undefined });
    const cues = await transcribe(resolveConnector(ref), new Uint8Array(await audio.arrayBuffer()), { signal: req.signal, mediaType: audio.type || "audio/mpeg" });
    return Response.json({ cues }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
