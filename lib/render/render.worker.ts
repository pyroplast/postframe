/// <reference lib="webworker" />
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { browserEnv } from "./browser-env";
import { renderSvg, type RenderExtras } from "./render-svg";
import type { StyleOptions } from "./options";
import type { Post } from "@/lib/post/types";
import { asset } from "@/lib/runtime";

export type WorkerRequest =
  | { id: number; kind: "svg"; post: Post; style: StyleOptions; extras?: RenderExtras }
  | { id: number; kind: "png"; post: Post; style: StyleOptions; extras?: RenderExtras };

export type WorkerResponse =
  | { id: number; ok: true; svg: string; width: number; height: number; png?: Uint8Array }
  | { id: number; ok: false; error: string };

const env = browserEnv();
let wasm: Promise<void> | undefined;

async function handle(req: WorkerRequest): Promise<WorkerResponse> {
  const out = await renderSvg(req.post, req.style, env, req.extras);
  if (req.kind === "svg") return { id: req.id, ok: true, ...out };
  wasm ??= initWasm(fetch(asset("/wasm/resvg.wasm")));
  await wasm;
  const png = new Resvg(out.svg, { fitTo: { mode: "width", value: Math.round(out.width * req.style.scale) }, font: { loadSystemFonts: false } }).render().asPng();
  return { id: req.id, ok: true, ...out, png };
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  handle(e.data)
    .then((res) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(res, res.ok && res.png ? [res.png.buffer] : []))
    .catch((err: unknown) => (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: e.data.id, ok: false, error: err instanceof Error ? err.message : String(err) }));
};
