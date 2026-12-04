"use client";
import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";
import { renderBackgroundPng, renderCaptionPng, renderPngBytes } from "@/lib/render/client";
import { IS_STATIC, api, asset } from "@/lib/runtime";
import { AiError } from "@/lib/ai/types";
import { callsFromBrowser } from "@/lib/ai/providers";
import { transcriptionSupport, NO_TRANSCRIPTION } from "@/lib/ai/transcribe";
import { fullConnector } from "@/lib/client/ai";
import type { FrameRenderer, EmbedInput } from "./build";
import type { VideoOptions } from "./options";
import type { Cue } from "./srt";
import type { VideoJob } from "./plan";

export const browserFrameRenderer: FrameRenderer = {
  async card(post, style, extras) {
    const r = await renderPngBytes(post, { ...style, scale: 1 }, extras);
    return { png: r.png, width: r.svg.width, height: r.svg.height };
  },
  background: (style, w, h) => renderBackgroundPng(style, w, h),
  caption: (text, w, h) => renderCaptionPng(text, w, h),
};

/* ---------------- ffmpeg.wasm (static demo) ---------------- */

const CORE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
type FFmpegInstance = import("@ffmpeg/ffmpeg").FFmpeg;
let ffmpegPromise: Promise<FFmpegInstance> | undefined;

async function toBlobURL(url: string, type: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not download the video engine (${r.status}).`);
  return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type }));
}

/**
 * Loads ffmpeg.wasm (~30 MB, cached by the browser after the first time). The wrapper is served
 * from /vendor/ffmpeg (copied on install) and imported at runtime, because bundlers can't
 * follow its dynamic worker URL.
 */
export function loadFfmpegWasm(): Promise<FFmpegInstance> {
  ffmpegPromise ??= (async () => {
    const url = new URL(asset("/vendor/ffmpeg/index.js"), location.href).href;
    const { FFmpeg } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as typeof import("@ffmpeg/ffmpeg");
    const ff = new FFmpeg();
    await ff.load({
      coreURL: await toBlobURL(`${CORE}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${CORE}/ffmpeg-core.wasm`, "application/wasm"),
    });
    return ff;
  })().catch((e: unknown) => {
    ffmpegPromise = undefined;
    throw e;
  });
  return ffmpegPromise;
}

async function withWasm<T>(files: VideoJob["files"], fn: (ff: FFmpegInstance) => Promise<T>): Promise<T> {
  const ff = await loadFfmpegWasm();
  for (const f of files) await ff.writeFile(f.name, typeof f.data === "string" ? new TextEncoder().encode(f.data) : f.data);
  try {
    return await fn(ff);
  } finally {
    for (const f of files) await ff.deleteFile(f.name).catch(() => undefined);
  }
}

export async function runJobInBrowser(job: VideoJob, onProgress?: (ratio: number) => void): Promise<Uint8Array> {
  return withWasm(job.files, async (ff) => {
    const handler = ({ progress }: { progress: number }) => onProgress?.(Math.max(0, Math.min(1, progress)));
    ff.on("progress", handler);
    try {
      const code = await ff.exec(job.args);
      if (code !== 0) throw new Error(`ffmpeg.wasm exited with code ${code}.`);
      const out = await ff.readFile("out.mp4");
      await ff.deleteFile("out.mp4").catch(() => undefined);
      return out as Uint8Array;
    } finally {
      ff.off("progress", handler);
    }
  });
}

async function wasmProbe(data: Uint8Array): Promise<{ hasAudio: boolean; width?: number; height?: number }> {
  const ff = await loadFfmpegWasm();
  let log = "";
  const onLog = ({ message }: { message: string }) => {
    log += message + "\n";
  };
  ff.on("log", onLog);
  try {
    await withWasm([{ name: "probe.mp4", data }], (f) => f.exec(["-hide_banner", "-i", "probe.mp4"]));
  } finally {
    ff.off("log", onLog);
  }
  const v = /Video:[^\n]*?(\d{2,5})x(\d{2,5})/.exec(log);
  return { hasAudio: /Audio:/.test(log), width: v ? Number(v[1]) : undefined, height: v ? Number(v[2]) : undefined };
}

/** The post's MP4 for the static demo (video.twimg.com allows CORS). */
export async function browserEmbed(post: Post): Promise<EmbedInput | undefined> {
  const m = post.media.find((x) => (x.type === "video" || x.type === "gif") && x.videoUrl);
  if (!m?.videoUrl) return undefined;
  const r = await fetch(m.videoUrl);
  if (!r.ok) throw new Error(`Could not download the post video (HTTP ${r.status}).`);
  const data = new Uint8Array(await r.arrayBuffer());
  const p = await wasmProbe(data);
  return { data, hasAudio: p.hasAudio && m.type === "video", width: p.width ?? m.width, height: p.height ?? m.height };
}

/* ---------------- self-hosted: render on the server ---------------- */

export interface ServerVideoPayload {
  kind: "post" | "thread";
  post?: Post;
  posts?: Post[];
  style: StyleOptions;
  options: VideoOptions;
  cues?: Cue[];
  title?: string;
  subtitle?: string;
  summary?: string;
}

export async function renderOnServer(payload: ServerVideoPayload, music?: File, signal?: AbortSignal): Promise<Blob> {
  const form = new FormData();
  form.append("payload", JSON.stringify(payload));
  if (music) form.append("music", music);
  const r = await fetch(api("/api/video"), { method: "POST", body: form, signal });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? `Video render failed (HTTP ${r.status}).`);
  }
  return r.blob();
}

/* ---------------- subtitles ---------------- */

/** Small mono MP3 of the post's video, for transcription. */
export async function postAudio(post: Post): Promise<Uint8Array> {
  const m = post.media.find((x) => x.type === "video" && x.videoUrl);
  if (!m?.videoUrl) throw new Error("This post has no video with sound.");
  if (!IS_STATIC) {
    const r = await fetch(api("/api/video/audio"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: m.videoUrl }) });
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Could not extract audio.");
    return new Uint8Array(await r.arrayBuffer());
  }
  const video = new Uint8Array(await (await fetch(m.videoUrl)).arrayBuffer());
  return withWasm([{ name: "a.mp4", data: video }], async (ff) => {
    await ff.exec(["-hide_banner", "-i", "a.mp4", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", "-y", "a.mp3"]);
    const out = (await ff.readFile("a.mp3")) as Uint8Array;
    await ff.deleteFile("a.mp3").catch(() => undefined);
    return out;
  });
}

/** Transcribes with the user's connector: from the browser when allowed, else via the stateless relay. */
export async function transcribeWith(connectorId: string, audio: Uint8Array, signal?: AbortSignal): Promise<Cue[]> {
  const c = await fullConnector(connectorId);
  if (!transcriptionSupport(c)) throw new AiError(NO_TRANSCRIPTION, "config");
  if (callsFromBrowser(c)) {
    const { transcribe } = await import("@/lib/ai/transcribe");
    return transcribe(c, audio, { browser: true, signal });
  }
  if (IS_STATIC) throw new AiError("This provider needs the server relay, which the static demo doesn't have.", "config");
  const form = new FormData();
  if (c.origin === "server") form.append("connectorId", c.id);
  else form.append("connector", JSON.stringify(c));
  form.append("audio", new Blob([audio as BlobPart], { type: "audio/mpeg" }), "audio.mp3");
  const r = await fetch(api("/api/ai/transcribe"), { method: "POST", body: form, signal });
  const j = (await r.json()) as { cues?: Cue[]; error?: string; kind?: AiError["kind"] };
  if (!r.ok) throw new AiError(j.error ?? "Transcription failed.", j.kind ?? "unknown");
  return j.cues ?? [];
}
