import { z } from "zod";
import { renderPostToFile, type ImageFormat } from "@/lib/render/server";
import { postInputSchema, resolvePostInput } from "@/lib/server/render-request";
import { serverSourceContext } from "@/lib/server/source-context";
import { apiError, v1 } from "@/lib/server/api";
import { apiStyle } from "@/lib/server/presets";
import { FORMATS, fileResponse, styleRefSchema } from "@/lib/server/v1-common";

const body = postInputSchema.merge(styleRefSchema).extend({ format: z.enum(FORMATS).default("png"), alt: z.string().max(2000).optional() });

/** POST /api/v1/render — { url | id | post | custom, preset?, style?, size?, theme?, scale?, format? } */
export const POST = v1(async (req) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(`Invalid body: ${parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ")}`);
  const b = parsed.data;
  const style = apiStyle(b);
  const { post } = await resolvePostInput(b, serverSourceContext(req));
  const file = await renderPostToFile(post, style, b.format as ImageFormat, {}, b.alt ?? "");
  return fileResponse(post, "image", b.format, file.body, file.mime);
});
