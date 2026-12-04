import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import type { ExportMeta } from "@/lib/render/metadata";

export interface PageImage {
  png: Uint8Array;
  /** Logical size in CSS pixels (the PNG may be 2× or 3×). */
  width: number;
  height: number;
}

/** One PDF page per image; page size follows the image (1 CSS px = 0.75 pt). Source link goes in the PDF metadata. */
export async function buildPdf(pages: PageImage[], meta: ExportMeta): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setSubject(meta.comment);
  doc.setKeywords([meta.source || "custom post", "PostFrame"]);
  doc.setCreator("PostFrame");
  doc.setProducer("PostFrame (pdf-lib)");
  for (const p of pages) {
    const img = await doc.embedPng(p.png);
    const w = p.width * 0.75;
    const h = p.height * 0.75;
    const page = doc.addPage([w, h]);
    page.drawImage(img, { x: 0, y: 0, width: w, height: h });
  }
  return doc.save();
}

export async function buildZip(files: { name: string; data: Uint8Array | string }[], meta?: ExportMeta): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.data);
  if (meta) zip.file("SOURCE.txt", `${meta.title}\n${meta.comment}\n`);
  return zip.generateAsync({ type: "uint8array", compression: "STORE", ...(meta ? { comment: meta.comment } : {}) });
}

/** Runs async jobs with a fixed concurrency, reporting progress. Results keep input order. */
export async function runQueue<T, R>(items: T[], concurrency: number, job: (item: T, index: number) => Promise<R>, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < items.length) {
      if (signal?.aborted) return;
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await job(items[i], i) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
      onProgress?.(++done, items.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  for (let i = 0; i < items.length; i++) results[i] ??= { status: "rejected", reason: new Error("Cancelled") };
  return results;
}
