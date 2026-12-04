import { z } from "zod";
import { exportFilename } from "@/lib/render/metadata";
import type { Post } from "@/lib/post/types";
import { keepApiOutput } from "./history";

export const FORMATS = ["png", "jpeg", "webp", "svg", "html"] as const;
export const EXT: Record<(typeof FORMATS)[number], string> = { png: "png", jpeg: "jpg", webp: "webp", svg: "svg", html: "html" };

export const styleRefSchema = z.object({
  preset: z.string().max(80).optional(),
  style: z.unknown().optional(),
  size: z.string().max(12).optional(),
  theme: z.enum(["light", "dim", "dark", "custom"]).optional(),
  scale: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
});

/** Sends a rendered file, after saving it to outputs/history. */
export async function fileResponse(post: Post, kind: string, format: string, data: Uint8Array, mime: string, filename?: string): Promise<Response> {
  const name = filename ?? exportFilename(post, format === "jpeg" ? "jpg" : format);
  const id = await keepApiOutput(post, kind, format, name, data, mime);
  return new Response(data as BodyInit, {
    headers: {
      "content-type": mime,
      "content-disposition": `inline; filename="${name}"`,
      "cache-control": "no-store",
      ...(post.isCustom ? { "x-postframe-custom-post": "1" } : { "x-postframe-source": post.url }),
      ...(id != null ? { "x-postframe-history-id": String(id) } : {}),
    },
  });
}
