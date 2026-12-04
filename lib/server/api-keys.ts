import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** Creates a key like `pf_…`. Only its SHA-256 hash is stored; the plain key is returned once. */
export function createApiKey(name: string): { id: string; key: string; prefix: string } {
  const key = `pf_${randomBytes(24).toString("base64url")}`;
  const id = randomUUID();
  const prefix = key.slice(0, 7);
  getDb().insert(schema.apiKeys).values({ id, name: name.slice(0, 80) || "API key", prefix, hash: hash(key), createdAt: new Date() }).run();
  return { id, key, prefix };
}

export function verifyApiKey(key: string): { id: string; name: string } | null {
  if (!key.startsWith("pf_") || key.length > 100) return null;
  const db = getDb();
  const row = db
    .select({ id: schema.apiKeys.id, name: schema.apiKeys.name })
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.hash, hash(key)), isNull(schema.apiKeys.revokedAt)))
    .get();
  if (!row) return null;
  db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, row.id)).run();
  return row;
}

export function listApiKeys() {
  return getDb()
    .select({ id: schema.apiKeys.id, name: schema.apiKeys.name, prefix: schema.apiKeys.prefix, createdAt: schema.apiKeys.createdAt, lastUsedAt: schema.apiKeys.lastUsedAt, revokedAt: schema.apiKeys.revokedAt })
    .from(schema.apiKeys)
    .orderBy(desc(schema.apiKeys.createdAt))
    .all();
}

export function revokeApiKey(id: string): boolean {
  return getDb().update(schema.apiKeys).set({ revokedAt: new Date() }).where(and(eq(schema.apiKeys.id, id), isNull(schema.apiKeys.revokedAt))).run().changes > 0;
}
