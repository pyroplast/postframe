/// <reference lib="webworker" />
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { browserEnv } from "./browser-env";
import { renderBackgroundSvg, renderCaptionSvg, renderSvg, type RenderExtras, type SvgResult } from "./render-svg";
import type { StyleOptions } from "./options";
import type { Post } from "@/lib/post/types";
import { asset } from "@/lib/runtime";

export type WorkerRequest =
  | { id: number; kind: "svg"; post: Post; style: StyleOptions; extras?: RenderExtras }
  | { id: number; kind: "png"; post: Post; style: StyleOptions; extras?: RenderExtras }
  | { id: number; kind: "background"; style: StyleOptions; width: number; height: number }
  | { id: number; kind: "caption"; text: string; width: number; height: number };

export type WorkerResponse =
  | { id: number; ok: true; svg: string; width: number; height: number; png?: Uint8Array }
  | { id: number; ok: false; error: string };

const env = browserEnv();
let wasm: Promise<void> | undefined;

async function toPng(out: SvgResult, scale: number): Promise<Uint8Array> {
  wasm ??= initWasm(fetch(asset("/wasm/resvg.wasm")));
  await wasm;
  return new Resvg(out.svg, { fitTo: { mode: "width", value: Math.round(out.width * scale) }, font: { loadSystemFonts: false } }).render().asPng();
}

async function handle(req: WorkerRequest): Promise<WorkerResponse> {
  if (req.kind === "background") {
    const out = await renderBackgroundSvg(req.style, req.width, req.height, env);
    return { id: req.id, ok: true, ...out, png: await toPng(out, 1) };
  }
  if (req.kind === "caption") {
    const out = await renderCaptionSvg(req.text, req.width, req.height, env);
    return { id: req.id, ok: true, ...out, png: await toPng(out, 1) };
  }
  const out = await renderSvg(req.post, req.style, env, req.extras);
  if (req.kind === "svg") return { id: req.id, ok: true, ...out };
  return { id: req.id, ok: true, ...out, png: await toPng(out, req.style.scale) };
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  handle(e.data)
    .then((res) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(res, res.ok && res.png ? [res.png.buffer] : []))
    .catch((err: unknown) => (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: e.data.id, ok: false, error: err instanceof Error ? err.message : String(err) }));
};
