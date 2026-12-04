import { z } from "zod";
import { renderPostToFile, type ImageFormat } from "@/lib/render/server";
import { resolveStyle } from "@/lib/render/options";
import { exportFilename } from "@/lib/render/metadata";
import { postInputSchema, resolvePostInput } from "@/lib/server/render-request";
import { jsonError, serverSourceContext } from "@/lib/server/source-context";

const bodySchema = postInputSchema.extend({
  style: z.unknown().optional(),
  format: z.enum(["png", "jpeg", "webp", "svg", "html"]).default("png"),
});

/** Internal render endpoint used by the editor ("render on server") and tests. */
export async function POST(req: Request) {
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    return jsonError(`Invalid request: ${(e as Error).message}`);
  }
  try {
    const { post } = await resolvePostInput(body, serverSourceContext(req));
    const style = resolveStyle(body.style);
    const file = await renderPostToFile(post, style, body.format as ImageFormat);
    return new Response(file.body as BodyInit, {
      headers: {
        "content-type": file.mime,
        "content-disposition": `inline; filename="${exportFilename(post, body.format === "jpeg" ? "jpg" : body.format)}"`,
        "x-postframe-width": String(file.width),
        "x-postframe-height": String(file.height),
      },
    });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
