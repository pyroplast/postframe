import { z } from "zod";
import type { Post } from "@/lib/post/types";
import { applyDetectedEntities } from "./text";

const count = z.number().int().nonnegative().optional();

export const customPostSchema = z.object({
  name: z.string().min(1).max(100),
  handle: z.string().min(1).max(30).transform((h) => h.replace(/^@/, "")),
  avatarUrl: z.string().url().or(z.string().startsWith("data:image/")).optional(),
  verified: z.enum(["none", "blue", "business", "government"]).default("none"),
  text: z.string().max(25000),
  createdAt: z.string().optional(),
  metrics: z
    .object({ replies: count, reposts: count, quotes: count, likes: count, views: count, bookmarks: count })
    .default({}),
  media: z
    .array(z.object({ type: z.enum(["photo"]).default("photo"), url: z.string(), width: z.number().default(1200), height: z.number().default(675), alt: z.string().optional() }))
    .max(4)
    .default([]),
});

export type CustomPostInput = z.input<typeof customPostSchema>;

/** Builds a Post from user-typed content. Always flagged as custom. */
export function buildCustomPost(input: CustomPostInput): Post {
  const c = customPostSchema.parse(input);
  const { text, entities } = applyDetectedEntities(c.text);
  const id = `custom-${hash(`${c.handle}\n${c.text}`)}`;
  return {
    id,
    url: "",
    author: { name: c.name, handle: c.handle, avatarUrl: c.avatarUrl, verified: c.verified },
    text,
    entities,
    createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
    metrics: c.metrics,
    media: c.media.map((m) => ({ ...m, type: "photo" as const })),
    source: "manual",
    isCustom: true,
  };
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
