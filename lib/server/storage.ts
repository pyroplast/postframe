import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join, normalize } from "node:path";
import { randomUUID } from "node:crypto";
import { dataDir } from "@/lib/db";

/** Saves API outputs to DATA_DIR/outputs, or to S3-compatible storage when S3_BUCKET is set. */
export interface Stored {
  key: string;
  bytes: number;
}

function s3Configured(): boolean {
  return !!process.env.S3_BUCKET;
}

async function s3() {
  const { S3Client } = await import("@aws-sdk/client-s3");
  return new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: !!process.env.S3_ENDPOINT,
    credentials: process.env.S3_ACCESS_KEY_ID ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" } : undefined,
  });
}

const safeName = (n: string) => n.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);

export async function saveOutput(filename: string, data: Uint8Array, contentType: string): Promise<Stored> {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${day}/${randomUUID().slice(0, 8)}-${safeName(filename)}`;
  if (s3Configured()) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await s3()).send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: `postframe/${key}`, Body: data, ContentType: contentType }));
    return { key: `s3:postframe/${key}`, bytes: data.byteLength };
  }
  const dir = join(dataDir(), "outputs", day);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dataDir(), "outputs", key), data);
  return { key: `local:${key}`, bytes: data.byteLength };
}

/** Returns the file bytes, or a public URL to redirect to (S3 with S3_PUBLIC_URL). */
export async function readOutput(key: string): Promise<{ data?: Uint8Array; url?: string }> {
  if (key.startsWith("s3:")) {
    const k = key.slice(3);
    if (process.env.S3_PUBLIC_URL) return { url: `${process.env.S3_PUBLIC_URL.replace(/\/$/, "")}/${k}` };
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const r = await (await s3()).send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: k }));
    return { data: await r.Body!.transformToByteArray() };
  }
  const rel = normalize(key.replace(/^local:/, ""));
  if (rel.startsWith("..") || rel.startsWith("/")) throw new Error("Bad storage key.");
  return { data: new Uint8Array(await readFile(join(dataDir(), "outputs", rel))) };
}

export async function deleteOutput(key: string): Promise<void> {
  if (key.startsWith("s3:")) {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await (await s3()).send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key.slice(3) })).catch(() => undefined);
    return;
  }
  const rel = normalize(key.replace(/^local:/, ""));
  if (rel.startsWith("..") || rel.startsWith("/")) return;
  await rm(join(dataDir(), "outputs", rel), { force: true });
}
