import { exportFilename } from "@/lib/render/metadata";
import { jsonError, serverSourceContext } from "@/lib/server/source-context";
import { renderVideoRequest, videoRequestSchema } from "@/lib/server/video";

export const maxDuration = 300;

/**
 * Renders an MP4. Body: JSON, or multipart with a `payload` JSON field and an optional `music` file.
 * See lib/server/video.ts for the payload shape.
 */
export async function POST(req: Request) {
  let payload: unknown;
  let music: File | undefined;
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      payload = JSON.parse(String(form.get("payload") ?? "{}"));
      const m = form.get("music");
      music = m instanceof File && m.size > 0 ? m : undefined;
    } else payload = await req.json();
  } catch {
    return jsonError("Invalid request body.");
  }
  const parsed = videoRequestSchema.safeParse(payload);
  if (!parsed.success) return jsonError(`Invalid request: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  try {
    const { mp4, post } = await renderVideoRequest(parsed.data, serverSourceContext(req), music, req.signal);
    return new Response(mp4 as BodyInit, {
      headers: { "content-type": "video/mp4", "content-disposition": `inline; filename="${exportFilename(post, "mp4", parsed.data.kind === "thread" ? "_thread" : "")}"`, "cache-control": "no-store" },
    });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
