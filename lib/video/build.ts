import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";
import type { RenderExtras } from "@/lib/render/render-svg";
import { scaleForCanvas } from "@/lib/render/render-svg";
import { carouselStyle, numbered, slidesFromPosts, type SlideOptions } from "@/lib/thread/compose";
import { cueTimeline, type Cue } from "./srt";
import { MAX_SLIDESHOW_SLIDES, VIDEO_SIZES, type VideoOptions } from "./options";
import { DRIFT_SCALE, concatList, postVideoArgs, slideshowArgs, slideshowDuration, typewriterStates, type JobFile, type VideoJob } from "./plan";

/** Renders PNGs for video frames. Server: satori + resvg-js. Browser: the render worker. Always at scale 1. */
export interface FrameRenderer {
  card(post: Post, style: StyleOptions, extras?: RenderExtras): Promise<{ png: Uint8Array; width: number; height: number }>;
  background(style: StyleOptions, width: number, height: number): Promise<Uint8Array>;
  caption(text: string, width: number, height: number): Promise<Uint8Array>;
}

export interface EmbedInput {
  /** The post's MP4. */
  data: Uint8Array;
  hasAudio: boolean;
  width: number;
  height: number;
}

export interface PostVideoExtras {
  embed?: EmbedInput;
  music?: { data: Uint8Array; ext: string };
  cues?: Cue[];
  onProgress?: (label: string) => void;
}

function frameStyle(style: StyleOptions, width: number, height: number): StyleOptions {
  return { ...style, scale: 1, background: { ...style.background, type: "none" }, size: { preset: "custom", width, height } };
}

async function captionTrack(cues: Cue[], duration: number, W: number, H: number, r: FrameRenderer, files: JobFile[]): Promise<string> {
  const segs = cueTimeline(cues, duration);
  const names = new Map<string, string>();
  for (const s of segs) {
    if (names.has(s.text)) continue;
    const name = `sub${names.size}.png`;
    names.set(s.text, name);
    files.push({ name, data: await r.caption(s.text, W, H) });
  }
  files.push({ name: "subs.txt", data: concatList(segs.map((s) => ({ file: names.get(s.text)!, duration: s.end - s.start }))) });
  return "subs.txt";
}

/** Builds files + ffmpeg args for one post as a short vertical/square video. */
export async function buildPostVideoJob(post: Post, style: StyleOptions, o: VideoOptions, r: FrameRenderer, x: PostVideoExtras = {}): Promise<VideoJob> {
  const { width: W, height: H } = VIDEO_SIZES[o.size];
  const D = o.duration;
  const files: JobFile[] = [];
  const k = o.background === "drift" ? DRIFT_SCALE : 1;
  x.onProgress?.("Rendering background");
  files.push({ name: "bg.png", data: await r.background(style, Math.round(W * k), Math.round(H * k)) });

  // With an embedded video the card is drawn without media at its natural height and the video sits below it.
  const embed = o.includeVideo ? x.embed : undefined;
  let cardStyle: StyleOptions;
  let cardY = 0;
  let embedBox: { x: number; y: number; w: number; h: number } | undefined;
  if (embed) {
    const scaled = scaleForCanvas(style, W);
    cardStyle = { ...frameStyle(scaled, W, 0), show: { ...scaled.show, media: false } };
    const probe = await r.card(post, cardStyle);
    const pad = cardStyle.padding;
    const visible = probe.height - pad * 2;
    const gap = 28;
    let vw = Math.min(cardStyle.cardWidth, W - pad * 2);
    let vh = (vw * embed.height) / Math.max(1, embed.width);
    const room = H * 0.92 - visible - gap;
    if (vh > room) {
      vh = Math.max(H * 0.2, room);
      vw = (vh * embed.width) / Math.max(1, embed.height);
    }
    const top = Math.max(0, (H - (visible + gap + vh)) / 2);
    cardY = Math.round(top - pad);
    embedBox = { x: (W - vw) / 2, y: top + visible + gap, w: vw, h: vh };
  } else {
    cardStyle = frameStyle(style, W, H);
  }

  let card: { kind: "image"; file: string } | { kind: "sequence"; list: string };
  if (o.animation === "typewriter") {
    const chars = Array.from(post.text).length;
    const states = typewriterStates(chars, D);
    const seen = new Map<number, string>();
    for (const [i, s] of states.entries()) {
      if (seen.has(s.reveal)) continue;
      x.onProgress?.(`Rendering typewriter frame ${i + 1} of ${states.length}`);
      const name = `card${seen.size}.png`;
      seen.set(s.reveal, name);
      files.push({ name, data: (await r.card(post, cardStyle, { reveal: s.reveal })).png });
    }
    files.push({ name: "card.txt", data: concatList(states.map((s) => ({ file: seen.get(s.reveal)!, duration: s.duration }))) });
    card = { kind: "sequence", list: "card.txt" };
  } else {
    x.onProgress?.("Rendering card");
    files.push({ name: "card.png", data: (await r.card(post, cardStyle)).png });
    card = { kind: "image", file: "card.png" };
  }

  if (embed && embedBox) files.push({ name: "post.mp4", data: embed.data });
  if (x.music) files.push({ name: `music.${x.music.ext}`, data: x.music.data });
  let subs: string | undefined;
  if (x.cues?.length) {
    x.onProgress?.("Rendering subtitles");
    subs = await captionTrack(x.cues, D, W, H, r, files);
  }

  const args = postVideoArgs(
    {
      width: W,
      height: H,
      duration: D,
      bg: { file: "bg.png" },
      card,
      cardY,
      embed: embed && embedBox ? { file: "post.mp4", ...embedBox, audio: embed.hasAudio } : undefined,
      music: x.music ? { file: `music.${x.music.ext}` } : undefined,
      subs: subs ? { list: subs } : undefined,
    },
    o,
  );
  return { files, args, duration: D, width: W, height: H };
}

/** Builds files + ffmpeg args for a thread slideshow (one slide per post, optional cover/end card). */
export async function buildSlideshowJob(posts: Post[], style: StyleOptions, o: VideoOptions, r: FrameRenderer, extra: SlideOptions & { music?: { data: Uint8Array; ext: string }; onProgress?: (label: string) => void } = {}): Promise<VideoJob> {
  const { width: W, height: H } = VIDEO_SIZES[o.size];
  const slides = numbered(slidesFromPosts(posts, extra)).slice(0, MAX_SLIDESHOW_SLIDES);
  const st = carouselStyle({ ...style, scale: 1, size: { preset: "custom", width: W, height: H } });
  const files: JobFile[] = [];
  for (const [i, s] of slides.entries()) {
    extra.onProgress?.(`Rendering slide ${i + 1} of ${slides.length}`);
    files.push({ name: `s${i}.png`, data: (await r.card(s.post, st, s.extras)).png });
  }
  if (extra.music) files.push({ name: `music.${extra.music.ext}`, data: extra.music.data });
  const args = slideshowArgs(
    slides.map((_, i) => `s${i}.png`),
    o,
    extra.music ? `music.${extra.music.ext}` : undefined,
  );
  return { files, args, duration: slideshowDuration(slides.length, o.slideSeconds, o.transition), width: W, height: H };
}

export function audioExt(name: string, type: string): string {
  const m = /\.([a-z0-9]{2,4})$/i.exec(name)?.[1]?.toLowerCase();
  if (m && ["mp3", "m4a", "aac", "wav", "ogg", "opus", "flac"].includes(m)) return m;
  if (type.includes("mpeg")) return "mp3";
  if (type.includes("wav")) return "wav";
  if (type.includes("ogg")) return "ogg";
  return "m4a";
}
