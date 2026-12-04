import type { VideoOptions } from "./options";

/** Files the ffmpeg run needs, by name (written to a temp dir or ffmpeg.wasm's FS). */
export type JobFile = { name: string; data: Uint8Array | string };
export interface VideoJob {
  files: JobFile[];
  args: string[];
  duration: number;
  width: number;
  height: number;
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** An ffconcat list showing each image for its duration (the last entry is repeated so its duration counts). */
export function concatList(items: { file: string; duration: number }[]): string {
  const lines = ["ffconcat version 1.0"];
  for (const it of items) lines.push(`file '${it.file}'`, `duration ${f(it.duration)}`);
  if (items.length) lines.push(`file '${items[items.length - 1].file}'`);
  return lines.join("\n") + "\n";
}

/** Typewriter timing: how many characters are visible in each state and for how long. */
export function typewriterStates(chars: number, duration: number, maxStates = 36): { reveal: number; duration: number }[] {
  const lead = 0.4;
  const typing = Math.min(duration * 0.55, Math.max(1.2, chars * 0.045));
  const k = Math.max(1, Math.min(chars, maxStates));
  const states = [{ reveal: 0, duration: lead }];
  for (let i = 1; i <= k; i++) states.push({ reveal: Math.round((chars * i) / k), duration: typing / k });
  states[states.length - 1].duration += Math.max(0, duration - lead - typing);
  return states;
}

const ENCODE = (fps: number, d: number, audio: boolean) => [
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(fps),
  ...(audio ? ["-c:a", "aac", "-b:a", "160k"] : []),
  "-movflags", "+faststart", "-t", f(d), "-y", "out.mp4",
];

export interface PostVideoLayout {
  width: number;
  height: number;
  duration: number;
  /** Background image name and how much larger than the frame it was rendered (drift needs room). */
  bg: { file: string };
  card: { kind: "image"; file: string } | { kind: "sequence"; list: string };
  /** Card image position (full-frame cards sit at 0,0). */
  cardY: number;
  embed?: { file: string; x: number; y: number; w: number; h: number; audio: boolean };
  music?: { file: string };
  subs?: { list: string };
}

export const DRIFT_SCALE = 1.3;

export function postVideoArgs(l: PostVideoLayout, o: Pick<VideoOptions, "fps" | "animation" | "background" | "musicVolume" | "keepVideoAudio">): string[] {
  const { width: W, height: H, duration: D } = l;
  const fps = o.fps;
  const inputs: string[] = ["-loop", "1", "-framerate", String(fps), "-t", f(D), "-i", l.bg.file];
  if (l.card.kind === "image") inputs.push("-loop", "1", "-framerate", String(fps), "-t", f(D), "-i", l.card.file);
  else inputs.push("-f", "concat", "-safe", "0", "-i", l.card.list);
  let idx = 2;
  const embedIdx = l.embed ? idx++ : -1;
  if (l.embed) inputs.push("-t", f(D), "-i", l.embed.file);
  const musicIdx = l.music ? idx++ : -1;
  if (l.music) inputs.push("-stream_loop", "-1", "-i", l.music.file);
  const subsIdx = l.subs ? idx++ : -1;
  if (l.subs) inputs.push("-f", "concat", "-safe", "0", "-i", l.subs.list);

  const g: string[] = [];
  if (o.background === "zoom") g.push(`[0:v]scale=w='2*trunc(${W}*(1+0.1*t/${f(D)})/2)':h='2*trunc(${H}*(1+0.1*t/${f(D)})/2)':eval=frame,crop=${W}:${H},setsar=1[bg]`);
  else if (o.background === "drift") g.push(`[0:v]crop=${W}:${H}:x='(iw-${W})/2*(1+sin(2*PI*t/${f(D)}))':y='(ih-${H})/2*(1+cos(2*PI*t/${f(D)}))',setsar=1[bg]`);
  else g.push(`[0:v]scale=${W}:${H},setsar=1[bg]`);

  const fadeIn = o.animation === "typewriter" ? 0.3 : 0.6;
  const out = Math.min(0.5, D / 6);
  g.push(`[1:v]fps=${fps},format=rgba,fade=t=in:st=0:d=${fadeIn}:alpha=1,fade=t=out:st=${f(D - out)}:d=${f(out)}:alpha=1[card]`);
  const y = o.animation === "slide" ? `'${l.cardY}+if(lt(t,0.7),pow(1-t/0.7,2)*${Math.round(H * 0.12)},0)'` : String(l.cardY);
  g.push(`[bg][card]overlay=x=0:y=${y}:eof_action=repeat[v1]`);
  let last = "v1";
  if (l.embed) {
    const e = l.embed;
    g.push(`[${embedIdx}:v]scale=${even(e.w)}:${even(e.h)},setsar=1,format=rgba,fade=t=in:st=0:d=0.6:alpha=1,fade=t=out:st=${f(D - out)}:d=${f(out)}:alpha=1[ev]`);
    g.push(`[${last}][ev]overlay=x=${Math.round(e.x)}:y=${Math.round(e.y)}:eof_action=repeat[v2]`);
    last = "v2";
  }
  if (l.subs) {
    g.push(`[${subsIdx}:v]fps=${fps},format=rgba[sb]`, `[${last}][sb]overlay=0:0:eof_action=repeat[v3]`);
    last = "v3";
  }
  g.push(`[${last}]format=yuv420p[v]`);

  const audio: string[] = [];
  if (l.embed?.audio && o.keepVideoAudio) {
    g.push(`[${embedIdx}:a]atrim=0:${f(D)},asetpts=PTS-STARTPTS,afade=t=out:st=${f(D - out)}:d=${f(out)}[a0]`);
    audio.push("[a0]");
  }
  if (l.music) {
    g.push(`[${musicIdx}:a]atrim=0:${f(D)},asetpts=PTS-STARTPTS,volume=${o.musicVolume},afade=t=in:st=0:d=0.5,afade=t=out:st=${f(Math.max(0, D - 1.5))}:d=${f(Math.min(1.5, D))}[a1]`);
    audio.push("[a1]");
  }
  if (audio.length === 2) g.push(`[a0][a1]amix=inputs=2:duration=longest:normalize=0[a]`);
  else if (audio.length === 1) g.push(`${audio[0]}anull[a]`);

  return ["-hide_banner", ...inputs, "-filter_complex", g.join(";"), "-map", "[v]", ...(audio.length ? ["-map", "[a]"] : []), ...ENCODE(fps, D, audio.length > 0)];
}

export function slideshowDuration(n: number, seconds: number, transition: VideoOptions["transition"]): number {
  const t = transition === "none" || n < 2 ? 0 : 0.5;
  return n * seconds - (n - 1) * t;
}

export function slideshowArgs(slides: string[], o: Pick<VideoOptions, "fps" | "slideSeconds" | "transition" | "musicVolume">, music?: string): string[] {
  const S = o.slideSeconds;
  const fps = o.fps;
  const n = slides.length;
  const D = slideshowDuration(n, S, o.transition);
  const inputs = slides.flatMap((s) => ["-loop", "1", "-framerate", String(fps), "-t", f(S), "-i", s]);
  if (music) inputs.push("-stream_loop", "-1", "-i", music);
  const g: string[] = slides.map((_, i) => `[${i}:v]format=yuv420p,setsar=1[s${i}]`);
  if (n === 1) g.push(`[s0]null[v]`);
  else if (o.transition === "none") g.push(`${slides.map((_, i) => `[s${i}]`).join("")}concat=n=${n}:v=1:a=0[v]`);
  else {
    let prev = "s0";
    for (let i = 1; i < n; i++) {
      const outName = i === n - 1 ? "v" : `x${i}`;
      g.push(`[${prev}][s${i}]xfade=transition=${o.transition}:duration=0.5:offset=${f(i * (S - 0.5))}[${outName}]`);
      prev = outName;
    }
  }
  if (music) g.push(`[${n}:a]atrim=0:${f(D)},asetpts=PTS-STARTPTS,volume=${o.musicVolume},afade=t=in:st=0:d=0.5,afade=t=out:st=${f(Math.max(0, D - 1.5))}:d=1.5[a]`);
  return ["-hide_banner", ...inputs, "-filter_complex", g.join(";"), "-map", "[v]", ...(music ? ["-map", "[a]"] : []), ...ENCODE(fps, D, !!music)];
}
