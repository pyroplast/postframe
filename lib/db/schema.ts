import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";

/** Exports made in the browser (metadata only) or through the API (file stored in outputs). */
export const history = sqliteTable(
  "history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    source: text("source", { enum: ["browser", "api"] }).notNull(),
    kind: text("kind").notNull(),
    format: text("format").notNull(),
    filename: text("filename").notNull(),
    postId: text("post_id").notNull(),
    postUrl: text("post_url").notNull(),
    handle: text("handle").notNull(),
    isCustom: integer("is_custom", { mode: "boolean" }).notNull().default(false),
    /** Where the file was saved (local path key or S3 key); null for browser exports. */
    storageKey: text("storage_key"),
    bytes: integer("bytes"),
  },
  (t) => [index("history_created_idx").on(t.createdAt)],
);

export const presets = sqliteTable("presets", {
  name: text("name").primaryKey(),
  style: text("style", { mode: "json" }).notNull(),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** API keys are stored as SHA-256 hashes; the plain key is shown once at creation. */
export const apiKeys = sqliteTable("api_keys", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  hash: text("hash").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
});
