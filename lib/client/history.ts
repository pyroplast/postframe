"use client";
import type { Post } from "@/lib/post/types";
import { IS_STATIC, api } from "@/lib/runtime";

/** Records an export in the server's history (self-hosted only). Never blocks the export. */
export async function recordHistory(e: { kind: "image" | "carousel" | "pdf" | "video" | "zip"; post: Post; format: string; filename: string }): Promise<void> {
  if (IS_STATIC) return;
  try {
    await fetch(api("/api/history"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: e.kind, postId: e.post.id, postUrl: e.post.url, handle: e.post.author.handle, isCustom: e.post.isCustom, format: e.format, filename: e.filename }),
    });
  } catch {
    /* ignore */
  }
}
