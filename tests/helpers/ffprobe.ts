import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffprobeStatic from "ffprobe-static";
import ffmpegStatic from "ffmpeg-static";

export interface ProbeResult {
  duration: number;
  streams: { codec_type: string; codec_name: string; width?: number; height?: number; pix_fmt?: string }[];
}

export function ffprobe(mp4: Uint8Array): ProbeResult {
  const dir = mkdtempSync(join(tmpdir(), "pf-probe-"));
  const file = join(dir, "v.mp4");
  writeFileSync(file, mp4);
  const out = execFileSync(ffprobeStatic.path, ["-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height,pix_fmt", "-of", "json", file]).toString();
  const j = JSON.parse(out) as { format: { duration: string }; streams: ProbeResult["streams"] };
  return { duration: Number(j.format.duration), streams: j.streams };
}

/** Decodes every frame; throws if the file is not playable. */
export function decodeAll(mp4: Uint8Array): void {
  const dir = mkdtempSync(join(tmpdir(), "pf-decode-"));
  const file = join(dir, "v.mp4");
  writeFileSync(file, mp4);
  execFileSync(ffmpegStatic as unknown as string, ["-v", "error", "-xerror", "-i", file, "-f", "null", "-"]);
}
