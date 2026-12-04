import { exportFilename } from "@/lib/render/metadata";
import { serverSourceContext } from "@/lib/server/source-context";
import { apiError, v1 } from "@/lib/server/api";
import { apiStyle } from "@/lib/server/presets";
import { renderVideoRequest, videoRequestSchema } from "@/lib/server/video";
import { fileResponse, styleRefSchema } from "@/lib/server/v1-common";

export const maxDuration = 300;

const body = videoRequestSchema.merge(styleRefSchema.omit({ size: true, scale: true }));

/** POST /api/v1/video — JSON, or multipart with `payload` (JSON) and optional `music` file. */
export const POST = v1(async (req) => {
  let payload: unknown;
  let music: File | undefined;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData();
    payload = JSON.parse(String(form.get("payload") ?? "{}"));
    const m = form.get("music");
    music = m instanceof File && m.size > 0 ? m : undefined;
  } else payload = await req.json().catch(() => null);
  const parsed = body.safeParse(payload);
  if (!parsed.success) return apiError(`Invalid body: ${parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ")}`);
  const b = parsed.data;
  const style = apiStyle({ preset: b.preset, style: b.style, theme: b.theme });
  const { mp4, post } = await renderVideoRequest({ ...b, style }, serverSourceContext(req), music, req.signal);
  return fileResponse(post, "video", "mp4", mp4, "video/mp4", exportFilename(post, "mp4", b.kind === "thread" ? "_thread" : ""));
});
