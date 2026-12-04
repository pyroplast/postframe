import { describe, expect, it } from "vitest";
import { fetchPost } from "@/lib/sources";
import { DEFAULT_STYLE } from "@/lib/render/options";
import { renderBackgroundSvg, renderCaptionSvg, renderSvg } from "@/lib/render/render-svg";
import { rasterize } from "@/lib/render/server";
import { buildPostVideoJob, buildSlideshowJob, type FrameRenderer } from "@/lib/video/build";
import { videoOptionsSchema } from "@/lib/video/options";
import { concatList, typewriterStates, slideshowDuration } from "@/lib/video/plan";
import { cueTimeline, parseSubtitles, toSrt } from "@/lib/video/srt";
import { parseProbe, runVideoJob } from "@/lib/video/server";
import { revealSegments, textSegments } from "@/components/card/post-card";
import { fixtureFetch } from "../helpers/fixture-fetch";
import { offlineEnv } from "../helpers/render-env";
import { decodeAll, ffprobe } from "../helpers/ffprobe";
import { mkdirSync, writeFileSync } from "node:fs";

/** Keep outputs for manual inspection (scratch/ is git-ignored). */
function keep(name: string, mp4: Uint8Array) {
  mkdirSync("scratch/video-out", { recursive: true });
  writeFileSync(`scratch/video-out/${name}`, mp4);
}

const env = offlineEnv();
const offline: FrameRenderer = {
  async card(post, style, extras) {
    const r = await renderSvg(post, style, env, extras);
    return { png: rasterize(r, 1), width: r.width, height: r.height };
  },
  background: async (style, w, h) => rasterize(await renderBackgroundSvg(style, w, h, env), 1),
  caption: async (text, w, h) => rasterize(await renderCaptionSvg(text, w, h, env), 1),
};
const post = async () => (await fetchPost("https://x.com/jack/status/20", { fetch: fixtureFetch() })).post;

describe("subtitles", () => {
  it("parses SRT and VTT and round-trips", () => {
    const srt = "1\n00:00:00,500 --> 00:00:02,000\nHello <i>there</i>\n\n2\n00:00:02.500 --> 00:00:04.000\nSecond line\n";
    const cues = parseSubtitles(srt);
    expect(cues).toEqual([
      { start: 0.5, end: 2, text: "Hello there" },
      { start: 2.5, end: 4, text: "Second line" },
    ]);
    expect(parseSubtitles(toSrt(cues))).toEqual(cues);
    expect(parseSubtitles("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi")).toEqual([{ start: 1, end: 2, text: "Hi" }]);
  });

  it("builds a gap-free timeline", () => {
    const tl = cueTimeline([{ start: 1, end: 2, text: "a" }, { start: 1.5, end: 3, text: "b" }], 4);
    expect(tl.map((s) => [s.text, s.start, s.end])).toEqual([["", 0, 1], ["a", 1, 2], ["b", 2, 3], ["", 3, 4]]);
  });
});

describe("video planning", () => {
  it("typewriter states cover the whole duration and end fully revealed", () => {
    const s = typewriterStates(120, 8);
    expect(s[0].reveal).toBe(0);
    expect(s.at(-1)!.reveal).toBe(120);
    expect(s.reduce((n, x) => n + x.duration, 0)).toBeCloseTo(8, 5);
    expect(s.length).toBeLessThanOrEqual(37);
  });

  it("reveal hides the tail without changing the text", () => {
    const segs = revealSegments(textSegments("Hi @bob ok", [{ type: "mention", start: 3, end: 7, text: "@bob", href: "" }]), 5);
    expect(segs.map((s) => [s.text, !!s.hidden])).toEqual([["Hi ", false], ["@b", false], ["ob", true], [" ok", true]]);
  });

  it("writes concat lists with the last file repeated", () => {
    expect(concatList([{ file: "a.png", duration: 1 }, { file: "b.png", duration: 2.5 }])).toBe("ffconcat version 1.0\nfile 'a.png'\nduration 1\nfile 'b.png'\nduration 2.5\nfile 'b.png'\n");
    expect(slideshowDuration(4, 4, "fade")).toBe(14.5);
  });

  it("parses ffmpeg probe output", () => {
    const log = "Duration: 00:00:12.48, start: 0\n  Stream #0:0(und): Video: h264 (High), yuv420p, 720x1280 [SAR 1:1], 30 fps\n  Stream #0:1(und): Audio: aac (LC), 44100 Hz";
    expect(parseProbe(log)).toEqual({ duration: 12.48, width: 720, height: 1280, hasAudio: true });
  });
});

describe("video rendering (ffmpeg)", () => {
  it("renders a 5 s 1080x1920 MP4 from a fixture post", async () => {
    const o = videoOptionsSchema.parse({ duration: 5, animation: "slide", background: "zoom" });
    const job = await buildPostVideoJob(await post(), DEFAULT_STYLE, o, offline);
    const mp4 = await runVideoJob(job);
    keep("post-slide-zoom.mp4", mp4);
    const p = ffprobe(mp4);
    const v = p.streams.find((s) => s.codec_type === "video")!;
    expect(v).toMatchObject({ codec_name: "h264", width: 1080, height: 1920, pix_fmt: "yuv420p" });
    expect(p.duration).toBeGreaterThan(4.9);
    expect(p.duration).toBeLessThan(5.2);
    decodeAll(mp4);
  }, 120_000);

  it("renders typewriter + drift + subtitles + music, square", async () => {
    const o = videoOptionsSchema.parse({ duration: 5, size: "1080x1080", animation: "typewriter", background: "drift" });
    const music = await runVideoJob({ files: [], args: ["-hide_banner", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "aac", "-y", "out.mp4"], duration: 2, width: 0, height: 0 });
    const job = await buildPostVideoJob(await post(), DEFAULT_STYLE, o, offline, { music: { data: music, ext: "m4a" }, cues: [{ start: 0.5, end: 2.5, text: "Hello, subtitles 👋" }] });
    expect(job.files.some((f) => f.name === "subs.txt")).toBe(true);
    const mp4 = await runVideoJob(job);
    keep("post-typewriter-drift-subs.mp4", mp4);
    const p = ffprobe(mp4);
    expect(p.streams.map((s) => s.codec_type).sort()).toEqual(["audio", "video"]);
    expect(p.streams.find((s) => s.codec_type === "video")).toMatchObject({ width: 1080, height: 1080 });
    expect(p.duration).toBeCloseTo(5, 0);
    decodeAll(mp4);
  }, 120_000);

  it("renders a thread slideshow with crossfades", async () => {
    const t = await (await import("@/lib/sources")).fetchThread("1900000000000000105", { fetch: fixtureFetch() });
    const o = videoOptionsSchema.parse({ slideSeconds: 2, transition: "fade" });
    const job = await buildSlideshowJob(t.posts.slice(0, 3), DEFAULT_STYLE, o, offline, { title: { title: "A thread" } });
    const mp4 = await runVideoJob(job);
    keep("thread-slideshow.mp4", mp4);
    const p = ffprobe(mp4);
    expect(p.duration).toBeCloseTo(slideshowDuration(4, 2, "fade"), 0);
    decodeAll(mp4);
  }, 120_000);
});

describe("transcription", () => {
  it("turns Whisper-style segments into cues via an OpenAI-compatible server", async () => {
    const { startStubOpenAI } = await import("../helpers/stub-openai");
    const { transcribe } = await import("@/lib/ai/transcribe");
    const stub = await startStubOpenAI();
    try {
      const cues = await transcribe({ id: "w", provider: "openai-compatible", baseUrl: stub.url, model: "x", transcriptionModel: "whisper", capabilities: { vision: false, json: false } }, new Uint8Array([1, 2, 3]));
      expect(cues).toEqual([
        { start: 0.2, end: 1.8, text: "Hello there." },
        { start: 2, end: 3.6, text: "Second part." },
      ]);
      expect(stub.requests.at(-1)?.path).toBe("/v1/audio/transcriptions");
    } finally {
      await stub.close();
    }
  });

  it("explains when a connector cannot transcribe", async () => {
    const { transcribe, transcriptionSupport } = await import("@/lib/ai/transcribe");
    expect(transcriptionSupport({ provider: "anthropic" })).toBeNull();
    expect(transcriptionSupport({ provider: "openai-compatible" })).toBeNull();
    expect(transcriptionSupport({ provider: "google" })).toBe("gemini");
    await expect(transcribe({ id: "c", provider: "anthropic", model: "m", capabilities: { vision: true, json: true } }, new Uint8Array())).rejects.toThrow(/upload an \.srt/);
  });
});
