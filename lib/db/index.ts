import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

export function dataDir(): string {
  return resolve(process.env.DATA_DIR ?? join(process.cwd(), "data"));
}

const g = globalThis as unknown as { __postframeDb?: Db };

/** Opens (and migrates) the SQLite database on first use. Lives in DATA_DIR/postframe.db. */
export function getDb(): Db {
  if (!g.__postframeDb) {
    const dir = dataDir();
    mkdirSync(dir, { recursive: true });
    const sqlite = new Database(process.env.POSTFRAME_DB ?? join(dir, "postframe.db"));
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
    const db = drizzle(sqlite, { schema });
    migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
    g.__postframeDb = db;
  }
  return g.__postframeDb;
}

export { schema };
