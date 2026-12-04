import "server-only";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegStatic from "ffmpeg-static";
import { rasterize, serverEnv } from "@/lib/render/server";
import { renderBackgroundSvg, renderCaptionSvg, renderSvg } from "@/lib/render/render-svg";
import type { FrameRenderer } from "./build";
import type { JobFile, VideoJob } from "./plan";

export function ffmpegPath(): string {
  const p = process.env.FFMPEG_PATH || (ffmpegStatic as unknown as string | null);
  if (!p) throw new Error("ffmpeg is not available. Install ffmpeg or set FFMPEG_PATH.");
  return p;
}

function run(args: string[], cwd: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath(), args, { cwd, stdio: ["ignore", "ignore", "pipe"] });
    let log = "";
    child.stderr.on("data", (d: Buffer) => {
      log = (log + d.toString()).slice(-20_000);
    });
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, timeoutMs);
    signal?.addEventListener("abort", kill, { once: true });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", kill);
      if (code === 0) resolve(log);
      else reject(new Error(`ffmpeg failed (${signal?.aborted ? "cancelled" : `exit ${code}`}): ${log.split("\n").filter(Boolean).slice(-4).join(" | ")}`));
    });
  });
}

async function withDir<T>(files: JobFile[], fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "postframe-"));
  try {
    await Promise.all(files.map((f) => writeFile(join(dir, f.name), f.data)));
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Runs a video job with the native ffmpeg binary in a temporary directory. */
export async function runVideoJob(job: VideoJob, opts: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<Uint8Array> {
  return withDir(job.files, async (dir) => {
    await run(job.args, dir, opts.timeoutMs ?? 5 * 60_000, opts.signal);
    return new Uint8Array(await readFile(join(dir, "out.mp4")));
  });
}

/** Parses `ffmpeg -i` output for duration, size and audio presence. */
export function parseProbe(log: string): { duration?: number; width?: number; height?: number; hasAudio: boolean } {
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const v = /Stream #[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})/.exec(log);
  return {
    duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : undefined,
    width: v ? Number(v[1]) : undefined,
    height: v ? Number(v[2]) : undefined,
    hasAudio: /Stream #[^\n]*Audio:/.test(log),
  };
}

export async function probeMedia(data: Uint8Array, name = "in.mp4"): Promise<ReturnType<typeof parseProbe>> {
  return withDir([{ name, data }], async (dir) => {
    const log = await run(["-hide_banner", "-i", name, "-f", "null", "-t", "0.1", "-"], dir, 60_000).catch((e: Error) => e.message);
    return parseProbe(log);
  });
}

/** Extracts a small mono MP3 for transcription. */
export async function extractAudio(data: Uint8Array): Promise<Uint8Array> {
  return withDir([{ name: "in.mp4", data }], async (dir) => {
    await run(["-hide_banner", "-i", "in.mp4", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", "-y", "audio.mp3"], dir, 120_000);
    return new Uint8Array(await readFile(join(dir, "audio.mp3")));
  });
}

export function serverFrameRenderer(): FrameRenderer {
  const env = serverEnv;
  return {
    async card(post, style, extras) {
      const r = await renderSvg(post, style, env, extras);
      return { png: rasterize(r, 1), width: r.width, height: r.height };
    },
    async background(style, width, height) {
      return rasterize(await renderBackgroundSvg(style, width, height, env), 1);
    },
    async caption(text, width, height) {
      return rasterize(await renderCaptionSvg(text, width, height, env), 1);
    },
  };
}
