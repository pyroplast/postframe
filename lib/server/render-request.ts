import { z } from "zod";
import type { Post } from "@/lib/post/types";
import { buildCustomPost, customPostSchema, fetchPost } from "@/lib/sources";
import type { SourceContext } from "@/lib/sources/types";

/** Accepts either a full Post (from the editor), a post URL/ID, or a custom post. */
export const postInputSchema = z.object({
  post: z.custom<Post>((v) => !!v && typeof v === "object" && "author" in (v as object) && "text" in (v as object)).optional(),
  url: z.string().optional(),
  id: z.string().optional(),
  custom: customPostSchema.optional(),
});

export async function resolvePostInput(input: z.infer<typeof postInputSchema>, ctx: SourceContext): Promise<{ post: Post; warnings: string[] }> {
  if (input.post) return { post: input.post, warnings: [] };
  if (input.custom) return { post: buildCustomPost(input.custom), warnings: [] };
  const ref = input.url ?? input.id;
  if (!ref) throw new Error("Provide `url`, `id`, `post` or `custom`.");
  return fetchPost(ref, ctx);
}
