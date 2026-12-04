"use client";
/** Browser rendering API: runs satori/resvg in a Web Worker, so typing stays smooth. */
import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "./options";
import type { RenderExtras, SvgResult } from "./render-svg";
import type { WorkerRequest, WorkerResponse } from "./render.worker";
import { addJpegComment, addPngMetadata, exportMeta, htmlSnippet, svgWithMetadata, type ExportMeta } from "./metadata";

let worker: Worker | undefined;
let seq = 0;
const pending = new Map<number, { resolve: (r: WorkerResponse) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      pending.get(e.data.id)?.resolve(e.data);
      pending.delete(e.data.id);
    };
  }
  return worker;
}

type Req = WorkerRequest extends infer T ? (T extends unknown ? Omit<T, "id"> : never) : never;

function call(req: Req): Promise<WorkerResponse & { ok: true }> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, {
      resolve: (r) => (r.ok ? resolve(r) : reject(new Error(r.error))),
    });
    getWorker().postMessage({ ...req, id } as WorkerRequest);
  });
}

export async function renderPreview(post: Post, style: StyleOptions, extras?: RenderExtras): Promise<SvgResult> {
  const r = await call({ kind: "svg", post, style, extras });
  return { svg: r.svg, width: r.width, height: r.height };
}

export async function renderPngBytes(post: Post, style: StyleOptions, extras?: RenderExtras, meta: ExportMeta = exportMeta(post)): Promise<{ png: Uint8Array; svg: SvgResult }> {
  const r = await call({ kind: "png", post, style, extras });
  return { png: addPngMetadata(r.png!, meta), svg: { svg: r.svg, width: r.width, height: r.height } };
}

/** Video frames: style background only, and subtitle captions on transparent frames. */
export async function renderBackgroundPng(style: StyleOptions, width: number, height: number): Promise<Uint8Array> {
  return (await call({ kind: "background", style, width, height })).png!;
}
export async function renderCaptionPng(text: string, width: number, height: number): Promise<Uint8Array> {
  return (await call({ kind: "caption", text, width, height })).png!;
}

export type ExportFormat = "png" | "jpeg" | "webp" | "svg" | "html";

async function convert(png: Uint8Array, type: "image/jpeg" | "image/webp"): Promise<Uint8Array> {
  const bmp = await createImageBitmap(new Blob([png as BlobPart], { type: "image/png" }));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(bmp, 0, 0);
  return new Uint8Array(await (await c.convertToBlob({ type, quality: 0.92 })).arrayBuffer());
}

export async function exportBlob(post: Post, style: StyleOptions, format: ExportFormat, extras?: RenderExtras, alt = ""): Promise<Blob> {
  const meta = exportMeta(post);
  if (format === "svg" || format === "html") {
    const s = await renderPreview(post, style, extras);
    return format === "svg"
      ? new Blob([svgWithMetadata(s.svg, meta)], { type: "image/svg+xml" })
      : new Blob([htmlSnippet(s.svg, meta, alt || meta.title)], { type: "text/html" });
  }
  const { png } = await renderPngBytes(post, style, extras);
  if (format === "png") return new Blob([png as BlobPart], { type: "image/png" });
  if (format === "jpeg") return new Blob([addJpegComment(await convert(png, "image/jpeg"), meta) as BlobPart], { type: "image/jpeg" });
  return new Blob([(await convert(png, "image/webp")) as BlobPart], { type: "image/webp" });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function copyPngToClipboard(post: Post, style: StyleOptions, extras?: RenderExtras): Promise<void> {
  // Pass a promise so Safari keeps the user-gesture context.
  const blob = renderPngBytes(post, style, extras).then(({ png }) => new Blob([png as BlobPart], { type: "image/png" }));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
