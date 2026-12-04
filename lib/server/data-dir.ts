import { join, resolve } from "node:path";

/** Runtime data folder (database, outputs, font cache). Vercel functions can only write to /tmp. */
export function dataDir(): string {
  const fallback = process.env.VERCEL ? "/tmp/postframe" : join(process.cwd(), "data");
  // Never part of the build output.
  return resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || fallback);
}
