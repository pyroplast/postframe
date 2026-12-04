import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { Post } from "@/lib/post/types";
import { deleteOutput, saveOutput } from "./storage";

export type HistoryRow = typeof schema.history.$inferSelect;

export function addHistory(e: { source: "browser" | "api"; kind: string; format: string; filename: string; postId: string; postUrl: string; handle: string; isCustom: boolean; storageKey?: string; bytes?: number }): number {
  const r = getDb()
    .insert(schema.history)
    .values({ ...e, createdAt: new Date() })
    .returning({ id: schema.history.id })
    .get();
  return r.id;
}

export function listHistory(limit = 200): HistoryRow[] {
  return getDb().select().from(schema.history).orderBy(desc(schema.history.createdAt), desc(schema.history.id)).limit(limit).all();
}

export function getHistory(id: number): HistoryRow | undefined {
  return getDb().select().from(schema.history).where(eq(schema.history.id, id)).get();
}

export async function deleteHistory(id: number): Promise<boolean> {
  const row = getHistory(id);
  if (!row) return false;
  if (row.storageKey) await deleteOutput(row.storageKey);
  getDb().delete(schema.history).where(eq(schema.history.id, id)).run();
  return true;
}

/** Saves an API output (unless SAVE_API_OUTPUTS=0) and records it. Returns the history id, if saved. */
export async function keepApiOutput(post: Post, kind: string, format: string, filename: string, data: Uint8Array, mime: string): Promise<number | undefined> {
  if (process.env.SAVE_API_OUTPUTS === "0") return undefined;
  const stored = await saveOutput(filename, data, mime);
  return addHistory({ source: "api", kind, format, filename, postId: post.id, postUrl: post.isCustom ? "" : post.url, handle: post.author.handle, isCustom: post.isCustom, storageKey: stored.key, bytes: stored.bytes });
}
