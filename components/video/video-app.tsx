"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Captions, Download, Film, Languages, Loader2, Music, Plus, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Post } from "@/lib/post/types";
import { loadPost, loadThread } from "@/lib/client/fetch-post";
import { useSharedStyle } from "@/components/editor/use-shared-style";
import { StyleDock } from "@/components/editor/style-dock";
import { Preview } from "@/components/editor/preview";
import { CustomPostDialog } from "@/components/editor/custom-post-dialog";
import { Field, Range, Segmented, Toggle, inputCls } from "@/components/editor/controls";
import { IS_STATIC } from "@/lib/runtime";
import { videoOptionsSchema, VIDEO_SIZES, MAX_SLIDESHOW_SLIDES, type VideoOptions } from "@/lib/video/options";
import { parseSubtitles, toSrt, type Cue } from "@/lib/video/srt";
import { audioExt, buildPostVideoJob, buildSlideshowJob } from "@/lib/video/build";
import { browserEmbed, browserFrameRenderer, postAudio, renderOnServer, runJobInBrowser, transcribeWith } from "@/lib/video/client";
import { slideshowDuration } from "@/lib/video/plan";
import { downloadBlob } from "@/lib/render/client";
import { exportFilename } from "@/lib/render/metadata";
import { pickConnectorId, runTask, useConnectors } from "@/lib/client/ai";
import { recordHistory } from "@/lib/client/history";
import { SAMPLE_POST } from "@/components/editor/sample-post";

type Mode = "post" | "thread";

export function VideoApp() {
  const { style, patchStyle, setStyle } = useSharedStyle();
  const [mode, setMode] = useState<Mode>("post");
  const [url, setUrl] = useState("");
  const [post, setPost] = useState<Post>(SAMPLE_POST);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(false);
  const [o, setO] = useState<VideoOptions>(() => videoOptionsSchema.parse({}));
  const [music, setMusic] = useState<File | null>(null);
  const [srt, setSrt] = useState("");
  const [subLang, setSubLang] = useState("");
  const [subBusy, setSubBusy] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customKey, setCustomKey] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const { connectors } = useConnectors();
  const set = (p: Partial<VideoOptions>) => setO((x) => ({ ...x, ...p }));

  const video = post.media.find((m) => (m.type === "video" || m.type === "gif") && m.videoUrl);
  const cues: Cue[] = useMemo(() => parseSubtitles(srt), [srt]);
  const { width: W, height: H } = VIDEO_SIZES[o.size];
  const frameStyle = useMemo(() => ({ ...style, size: { preset: "custom" as const, width: W, height: H } }), [style, W, H]);
  const totalSeconds = mode === "post" ? o.duration : slideshowDuration(Math.min(MAX_SLIDESHOW_SLIDES, posts.length + (title ? 1 : 0) + (summary ? 1 : 0)), o.slideSeconds, o.transition);

  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  async function load() {
    if (!url.trim()) return;
    setLoading(true);
    try {
      if (mode === "post") {
        const r = await loadPost(url.trim());
        setPost(r.post);
        setSrt("");
        const v = r.post.media.find((m) => m.type === "video" && m.durationMs);
        if (v?.durationMs) set({ duration: Math.max(5, Math.min(30, Math.round(v.durationMs / 1000))) });
      } else {
        const t = await loadThread(url.trim());
        setPosts(t.posts);
        if (!t.complete && t.note) toast.message(t.note);
      }
    } catch (e) {
      toast.error("Could not load that", { description: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }

  async function subtitles() {
    const id = pickConnectorId("transcribe", connectors);
    if (!id) return toast.error("Connect a model in Settings to transcribe, or upload an .srt file.");
    setSubBusy("Extracting audio…");
    try {
      const audio = await postAudio(post);
      setSubBusy("Transcribing…");
      let got = await transcribeWith(id, audio);
      if (subLang.trim() && got.length) {
        setSubBusy(`Translating to ${subLang}…`);
        const out: Cue[] = [];
        for (let i = 0; i < got.length; i += 60) {
          const chunk = got.slice(i, i + 60);
          const r = await runTask("translate", { posts: chunk.map((c, k) => ({ id: String(i + k), text: c.text, entities: [] })), targetLanguage: subLang.trim() });
          out.push(...chunk.map((c, k) => ({ ...c, text: r.output.posts[k]?.text ?? c.text })));
        }
        got = out;
      }
      if (!got.length) toast.message("No speech found in this video.");
      setSrt(toSrt(got));
    } catch (e) {
      toast.error("Subtitles failed", { description: (e as Error).message });
    } finally {
      setSubBusy(null);
    }
  }

  async function render() {
    const ac = new AbortController();
    abort.current = ac;
    setResult(null);
    try {
      let blob: Blob;
      const first = mode === "post" ? post : posts[0];
      if (!first) throw new Error("Load a thread first.");
      if (!IS_STATIC) {
        setStatus("Rendering on the server…");
        blob = await renderOnServer(
          mode === "post"
            ? { kind: "post", post, style, options: o, cues: cues.length ? cues : undefined }
            : { kind: "thread", posts, style, options: o, title: title || undefined, summary: summary || undefined },
          music ?? undefined,
          ac.signal,
        );
      } else {
        const musicIn = music ? { data: new Uint8Array(await music.arrayBuffer()), ext: audioExt(music.name, music.type) } : undefined;
        setStatus("Loading the video engine (first time ≈30 MB)…");
        const { loadFfmpegWasm } = await import("@/lib/video/client");
        await loadFfmpegWasm();
        const onProgress = (s: string) => setStatus(s);
        const job =
          mode === "post"
            ? await buildPostVideoJob(post, style, o, browserFrameRenderer, {
                embed: o.includeVideo && video ? await browserEmbed(post).catch(() => undefined) : undefined,
                music: musicIn,
                cues: cues.length ? cues : undefined,
                onProgress,
              })
            : await buildSlideshowJob(posts, style, o, browserFrameRenderer, { title: title ? { title } : undefined, summary: summary || undefined, music: musicIn, onProgress });
        setStatus("Encoding…");
        const bytes = await runJobInBrowser(job, (p) => setStatus(`Encoding… ${Math.round(p * 100)}%`));
        blob = new Blob([bytes as BlobPart], { type: "video/mp4" });
      }
      const name = exportFilename(first, "mp4", mode === "thread" ? "_thread" : "");
      setResult({ url: URL.createObjectURL(blob), blob, name });
      void recordHistory({ kind: "video", post: first, format: "mp4", filename: name });
    } catch (e) {
      if (!ac.signal.aborted) toast.error("Video failed", { description: (e as Error).message });
    } finally {
      setStatus(null);
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col gap-4 p-4 pb-24">
        <div className="flex flex-wrap items-end gap-3">
          <Segmented label="Make a video from" value={mode} onChange={(v) => setMode(v)} options={[{ value: "post", label: "A post" }, { value: "thread", label: "A thread (slideshow)" }]} />
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
        >
          <input className={`${inputCls} min-w-0 flex-1`} placeholder={mode === "post" ? "Post link or ID" : "Link to a post in the thread"} value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Post URL" />
          <Button type="submit" disabled={loading}>
            {loading ? <Loader2 className="animate-spin" /> : null} Load
          </Button>
          {mode === "post" ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCustomKey((k) => k + 1);
                setCustomOpen(true);
              }}
            >
              <Plus /> Custom post
            </Button>
          ) : null}
        </form>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex flex-col gap-4 rounded-xl border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Segmented label="Size" value={o.size} onChange={(v) => set({ size: v })} options={[{ value: "1080x1920", label: "9:16 1080×1920" }, { value: "1080x1080", label: "1:1 1080×1080" }]} />
              <Segmented label="Background motion" value={o.background} onChange={(v) => set({ background: v })} options={[{ value: "zoom", label: "Slow zoom" }, { value: "drift", label: "Drift" }, { value: "static", label: "Still" }]} />
            </div>
            {mode === "post" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Segmented label="Animation" value={o.animation} onChange={(v) => set({ animation: v })} options={[{ value: "fade", label: "Fade" }, { value: "slide", label: "Slide up" }, { value: "typewriter", label: "Typewriter" }]} />
                  <Range label="Length" value={o.duration} min={5} max={30} onChange={(duration) => set({ duration })} unit=" s" />
                </div>
                {video ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Toggle label="Include the post's video" checked={o.includeVideo} onChange={(includeVideo) => set({ includeVideo })} />
                    <Toggle label="Keep its sound" checked={o.keepVideoAudio} onChange={(keepVideoAudio) => set({ keepVideoAudio })} />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Range label="Seconds per slide" value={o.slideSeconds} min={2} max={10} onChange={(slideSeconds) => set({ slideSeconds })} unit=" s" />
                  <Segmented label="Transition" value={o.transition} onChange={(v) => set({ transition: v })} options={[{ value: "fade", label: "Crossfade" }, { value: "slideleft", label: "Slide" }, { value: "none", label: "Cut" }]} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Cover title (optional)">
                    <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
                  </Field>
                  <Field label="End card summary (optional)">
                    <input className={inputCls} value={summary} onChange={(e) => setSummary(e.target.value)} />
                  </Field>
                </div>
                <p className="text-sm text-muted-foreground">{posts.length ? `${posts.length} posts loaded${posts.length > MAX_SLIDESHOW_SLIDES ? `, the first ${MAX_SLIDESHOW_SLIDES} slides are used` : ""}.` : "Load a thread to make a slideshow."}</p>
              </>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
                <Music className="size-4" /> {music ? music.name : "Add music (optional)"}
                <input type="file" accept="audio/*" className="sr-only" onChange={(e) => setMusic(e.target.files?.[0] ?? null)} data-testid="music-input" />
              </label>
              {music ? (
                <>
                  <div className="w-40">
                    <Range label="Music volume" value={Math.round(o.musicVolume * 100)} min={0} max={100} onChange={(v) => set({ musicVolume: v / 100 })} unit="%" />
                  </div>
                  <Button size="icon-sm" variant="ghost" aria-label="Remove music" onClick={() => setMusic(null)}>
                    <X />
                  </Button>
                </>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">Only use music you have the rights to.</p>

            {mode === "post" ? (
              <div className="flex flex-col gap-2 rounded-lg border p-3">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <Captions className="size-4" /> Subtitles
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {video?.type === "video" ? (
                    <>
                      <input className={`${inputCls} w-40`} placeholder="Translate to (optional)" value={subLang} onChange={(e) => setSubLang(e.target.value)} aria-label="Subtitle language" />
                      <Button size="sm" variant="outline" disabled={subBusy !== null} onClick={subtitles}>
                        {subBusy ? <Loader2 className="animate-spin" /> : subLang ? <Languages /> : <Captions />} {subBusy ?? "Generate from the video's audio"}
                      </Button>
                    </>
                  ) : null}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
                    <Upload className="size-4" /> Upload .srt / .vtt
                    <input
                      type="file"
                      accept=".srt,.vtt,text/vtt,application/x-subrip"
                      className="sr-only"
                      data-testid="srt-input"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setSrt(await f.text());
                      }}
                    />
                  </label>
                </div>
                <textarea className={`${inputCls} h-28 py-1.5 font-mono text-xs`} value={srt} onChange={(e) => setSrt(e.target.value)} placeholder={"1\n00:00:00,500 --> 00:00:02,000\nYour subtitle"} aria-label="Subtitles (SRT)" />
                <p className="text-xs text-muted-foreground">{cues.length ? `${cues.length} cues` : "No subtitles"}. Subtitles are drawn into the video.</p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={render} disabled={status !== null || (mode === "thread" && posts.length === 0)} data-testid="video-render">
                {status ? <Loader2 className="animate-spin" /> : <Film />} Render {Math.round(totalSeconds)} s video
              </Button>
              {status ? (
                <>
                  <span className="text-sm text-muted-foreground" data-testid="video-status">
                    {status}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => abort.current?.abort()}>
                    Cancel
                  </Button>
                </>
              ) : null}
            </div>
            {IS_STATIC ? <p className="text-xs text-muted-foreground">The static demo encodes in your browser with ffmpeg.wasm, which is slower than a self-hosted server.</p> : null}
          </div>

          <div className="flex flex-col items-center gap-3">
            {result ? (
              <>
                <video src={result.url} controls playsInline className="max-h-[70dvh] w-full rounded-lg bg-black" data-testid="video-result" />
                <Button onClick={() => downloadBlob(result.blob, result.name)} data-testid="video-download">
                  <Download /> Download MP4
                </Button>
              </>
            ) : mode === "post" ? (
              <Preview post={post} style={frameStyle} className="w-full max-w-[320px]" />
            ) : posts[0] ? (
              <Preview post={posts[0]} style={frameStyle} extras={title ? { titleSlide: { title } } : undefined} className="w-full max-w-[320px]" />
            ) : null}
          </div>
        </div>
      </section>
      <StyleDock style={style} patch={patchStyle} setStyle={setStyle} />
      <CustomPostDialog key={customKey} open={customOpen} onOpenChange={setCustomOpen} initial={post} onSubmit={(p) => setPost(p)} />
    </div>
  );
}
