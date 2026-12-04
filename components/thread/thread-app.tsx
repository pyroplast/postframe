"use client";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Download, FileText, Images, Languages, Loader2, Plus, Sparkles, Trash2, Undo2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Post } from "@/lib/post/types";
import { loadPost, loadThread } from "@/lib/client/fetch-post";
import { useSharedStyle } from "@/components/editor/use-shared-style";
import { StyleDock } from "@/components/editor/style-dock";
import { Preview } from "@/components/editor/preview";
import { CustomPostDialog } from "@/components/editor/custom-post-dialog";
import { Field, Segmented, Toggle, inputCls } from "@/components/editor/controls";
import { carouselStyle, numbered, slidesFromPlan, slidesFromPosts, tallStyle, threadFilename, threadMeta, type Slide } from "@/lib/thread/compose";
import { buildPdf, buildZip, runQueue } from "@/lib/thread/package";
import { downloadBlob, renderPngBytes } from "@/lib/render/client";
import { formatUsage, runTask, useConnectors } from "@/lib/client/ai";
import type { CarouselPlan } from "@/lib/ai/tasks";
import { recordHistory } from "@/lib/client/history";

type Mode = "tall" | "images" | "carousel" | "pdf";
const MODES: { value: Mode; label: string }[] = [
  { value: "tall", label: "Tall image" },
  { value: "images", label: "Images" },
  { value: "carousel", label: "Carousel" },
  { value: "pdf", label: "PDF" },
];

export function ThreadApp() {
  const params = useSearchParams();
  const { style, patchStyle, setStyle } = useSharedStyle();
  const [url, setUrl] = useState(params.get("url") ?? "");
  const [posts, setPosts] = useState<Post[]>([]);
  const [original, setOriginal] = useState<Post[]>([]);
  const [note, setNote] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [addUrl, setAddUrl] = useState("");
  const [mode, setMode] = useState<Mode>("carousel");
  const [numbers, setNumbers] = useState(true);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [summary, setSummary] = useState("");
  const [plan, setPlan] = useState<CarouselPlan | null>(null);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiUsage, setAiUsage] = useState<string>();
  const [lang, setLang] = useState("English");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customKey, setCustomKey] = useState(0);
  const { connectors } = useConnectors();

  async function load(ref: string) {
    if (!ref.trim()) return;
    setLoading(true);
    try {
      const t = await loadThread(ref.trim());
      setPosts(t.posts);
      setOriginal(t.posts);
      setPlan(null);
      setNote(t.complete ? undefined : t.note);
    } catch (e) {
      toast.error("Could not load that thread", { description: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Deep link: /thread?url=… (loading sets state asynchronously, after the fetch).
    const u = params.get("url");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (u) void load(u);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    window.__postframeThread = { posts, style };
  }, [posts, style]);

  const slides: Slide[] = useMemo(() => {
    if (!posts.length) return [];
    const o = { title: title.trim() ? { title, subtitle } : undefined, summary: summary || undefined };
    return plan ? slidesFromPlan(posts, plan, o) : slidesFromPosts(posts, o);
  }, [posts, plan, title, subtitle, summary]);
  const pages = useMemo(() => numbered(slides, numbers), [slides, numbers]);
  const cStyle = useMemo(() => carouselStyle(style), [style]);
  const tStyle = useMemo(() => tallStyle(style), [style]);
  const tallExtras = useMemo(() => ({ extraPosts: posts.slice(1) }), [posts]);

  const move = (i: number, d: -1 | 1) =>
    setPosts((ps) => {
      const j = i + d;
      if (j < 0 || j >= ps.length) return ps;
      const n = [...ps];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const edit = (fn: (ps: Post[]) => Post[]) => {
    setPlan(null);
    setPosts(fn);
  };

  async function addByUrl() {
    if (!addUrl.trim()) return;
    try {
      const r = await loadPost(addUrl.trim());
      edit((ps) => [...ps, r.post]);
      setOriginal((o) => [...o, r.post]);
      setAddUrl("");
    } catch (e) {
      toast.error("Could not load that post", { description: (e as Error).message });
    }
  }

  async function ai<T>(name: string, fn: () => Promise<T & { usage: { inputTokens?: number; outputTokens?: number }; latencyMs: number; costUsd?: number; connector: { id: string } }>) {
    setAiBusy(name);
    try {
      const r = await fn();
      setAiUsage(`${r.connector.id} · ${formatUsage(r)}`);
      return r;
    } catch (e) {
      toast.error("AI request failed", { description: (e as Error).message });
      return undefined;
    } finally {
      setAiBusy(null);
    }
  }

  async function exportNow() {
    if (!posts.length) return;
    const meta = threadMeta(posts);
    try {
      if (mode === "tall") {
        setProgress({ done: 0, total: 1 });
        const { png } = await renderPngBytes(posts[0], tStyle, tallExtras, meta);
        const name = threadFilename(posts, "thread", "png");
        downloadBlob(new Blob([png as BlobPart], { type: "image/png" }), name);
        void recordHistory({ kind: "image", post: posts[0], format: "png", filename: name });
        return;
      }
      const jobs = mode === "images" ? posts.map((p) => ({ post: p, extras: {} })) : pages;
      const st = mode === "images" ? style : cStyle;
      setProgress({ done: 0, total: jobs.length });
      const results = await runQueue(jobs, 2, (j) => renderPngBytes(j.post, st, j.extras), (done, total) => setProgress({ done, total }));
      const failed = results.findIndex((r) => r.status === "rejected");
      if (failed >= 0) throw new Error(`Slide ${failed + 1}: ${((results[failed] as PromiseRejectedResult).reason as Error).message}`);
      const rendered = results.map((r) => (r as PromiseFulfilledResult<Awaited<ReturnType<typeof renderPngBytes>>>).value);
      if (mode === "pdf") {
        const pdf = await buildPdf(rendered.map((r) => ({ png: r.png, width: r.svg.width, height: r.svg.height })), meta);
        const name = threadFilename(posts, "carousel", "pdf");
        downloadBlob(new Blob([pdf as BlobPart], { type: "application/pdf" }), name);
        void recordHistory({ kind: "pdf", post: posts[0], format: "pdf", filename: name });
      } else {
        const pad = (n: number) => String(n).padStart(2, "0");
        const files = rendered.map((r, i) => ({ name: mode === "images" ? `${pad(i + 1)}_${posts[i].id}.png` : `slide-${pad(i + 1)}.png`, data: r.png }));
        const zip = await buildZip(files, meta);
        const name = threadFilename(posts, mode === "images" ? "images" : "carousel", "zip");
        downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), name);
        void recordHistory({ kind: mode === "images" ? "zip" : "carousel", post: posts[0], format: "zip", filename: name });
      }
    } catch (e) {
      toast.error("Export failed", { description: (e as Error).message });
    } finally {
      setProgress(null);
    }
  }

  const hasAi = connectors.length > 0;

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col gap-4 p-4 pb-24">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(url);
          }}
        >
          <input className={`${inputCls} min-w-0 flex-1`} placeholder="Paste the link to any post in a thread (the last one works best)" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Thread URL" />
          <Button type="submit" disabled={loading}>
            {loading ? <Loader2 className="animate-spin" /> : null} Load thread
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCustomKey((k) => k + 1);
              setCustomOpen(true);
            }}
            data-testid="thread-add-custom"
          >
            <Plus /> Custom post
          </Button>
        </form>
        {note ? <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">{note}</p> : null}

        {posts.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            Load a thread by URL, or build one from custom posts. Then reorder, remove, and export it as one tall image, separate images, a numbered carousel or a PDF.
          </div>
        ) : (
          <>
            <ol className="flex flex-col gap-2" data-testid="thread-posts">
              {posts.map((p, i) => (
                <li key={`${p.id}-${i}`} className="flex items-start gap-2 rounded-lg border p-2" data-testid="thread-post">
                  <span className="w-6 shrink-0 pt-1 text-center text-xs text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-muted-foreground">
                      {p.author.name} @{p.author.handle} {p.isCustom ? "· custom post" : ""}
                    </p>
                    <p className="line-clamp-2 text-sm">{p.text}</p>
                  </div>
                  <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => {
                      setPlan(null);
                      move(i, -1);
                    }}>
                    <ArrowUp />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={i === posts.length - 1} onClick={() => {
                      setPlan(null);
                      move(i, 1);
                    }}>
                    <ArrowDown />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Remove" onClick={() => edit((ps) => ps.filter((_, k) => k !== i))}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <input className={`${inputCls} min-w-0 flex-1`} placeholder="Add a missing post by URL" value={addUrl} onChange={(e) => setAddUrl(e.target.value)} aria-label="Add post URL" />
              <Button variant="outline" onClick={addByUrl}>
                <Plus /> Add
              </Button>
              {posts !== original ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setPlan(null);
                    setPosts(original);
                  }}
                >
                  <Undo2 /> Reset
                </Button>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 rounded-xl border p-3">
              <Segmented label="Export as" value={mode} onChange={(v) => setMode(v as Mode)} options={MODES} />
              {mode === "carousel" || mode === "pdf" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Cover title (optional)">
                    <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} data-testid="thread-title" />
                  </Field>
                  <Field label="Cover subtitle">
                    <input className={inputCls} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
                  </Field>
                  <Field label="End card summary (optional)">
                    <input className={inputCls} value={summary} onChange={(e) => setSummary(e.target.value)} />
                  </Field>
                  <div className="flex items-end">
                    <Toggle label='Slide numbers ("2 of 7")' checked={numbers} onChange={setNumbers} />
                  </div>
                </div>
              ) : null}
              {hasAi ? (
                <div className="flex flex-wrap items-center gap-2">
                  {mode === "carousel" || mode === "pdf" ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={aiBusy !== null}
                        onClick={async () => {
                          const r = await ai("plan", () => runTask("carousel-plan", { posts: posts.map((p) => ({ id: p.id, text: p.text })), maxChars: cStyle.size.height >= cStyle.size.width ? 420 : 300, title: true, summary: true }));
                          if (r) {
                            setPlan(r.output);
                            if (r.output.title) {
                              setTitle(r.output.title.title);
                              setSubtitle(r.output.title.subtitle ?? "");
                            }
                            if (r.output.summary) setSummary(r.output.summary);
                          }
                        }}
                      >
                        {aiBusy === "plan" ? <Loader2 className="animate-spin" /> : <Wand2 />} Plan slides with AI
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={aiBusy !== null}
                        onClick={async () => {
                          const r = await ai("hook", () => runTask("hook-summary", { author: posts[0].author.name, handle: posts[0].author.handle, texts: posts.map((p) => p.text) }));
                          if (r) {
                            setTitle(r.output.hook);
                            setSummary(r.output.summary);
                          }
                        }}
                      >
                        {aiBusy === "hook" ? <Loader2 className="animate-spin" /> : <Sparkles />} Write hook & summary
                      </Button>
                    </>
                  ) : null}
                  <input className={`${inputCls} w-32`} value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Target language" />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={aiBusy !== null}
                    onClick={async () => {
                      const r = await ai("translate", () => runTask("translate", { posts: posts.map((p) => ({ id: p.id, text: p.text, entities: p.entities })), targetLanguage: lang }));
                      if (r) {
                        const byId = new Map(r.output.posts.map((t) => [t.id, t]));
                        setPlan(null);
                        setPosts((ps) => ps.map((p) => ({ ...p, ...(byId.get(p.id) ?? {}), translatedFrom: r.output.sourceLanguage })));
                      }
                    }}
                  >
                    {aiBusy === "translate" ? <Loader2 className="animate-spin" /> : <Languages />} Translate thread
                  </Button>
                  {plan ? (
                    <Button size="sm" variant="ghost" onClick={() => setPlan(null)}>
                      <Undo2 /> One post per slide
                    </Button>
                  ) : null}
                  {aiUsage ? <span className="text-xs text-muted-foreground">{aiUsage}</span> : null}
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={exportNow} disabled={progress !== null} data-testid="thread-export">
                  {progress ? <Loader2 className="animate-spin" /> : mode === "pdf" ? <FileText /> : mode === "tall" ? <Download /> : <Images />}
                  {mode === "tall" ? "Download PNG" : mode === "pdf" ? "Download PDF" : "Download ZIP"}
                </Button>
                {progress ? (
                  <span className="text-sm text-muted-foreground" data-testid="thread-progress">
                    Rendering {progress.done} of {progress.total}…
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {mode === "tall" ? `${posts.length} posts in one image` : mode === "images" ? `${posts.length} images` : `${pages.length} slides at ${cStyle.size.width}×${cStyle.size.height}`}
                  </span>
                )}
              </div>
            </div>

            {mode === "tall" ? (
              <div className="flex justify-center rounded-xl bg-muted/40 p-4">
                <Preview post={posts[0]} style={tStyle} extras={tallExtras} className="max-w-xl" />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" data-testid="thread-slides">
                {(mode === "images" ? posts.map((p) => ({ post: p, extras: undefined })) : pages).map((s, i) => (
                  <SlidePreview key={i} post={s.post} style={mode === "images" ? style : cStyle} extras={s.extras} />
                ))}
              </div>
            )}
          </>
        )}
      </section>
      <StyleDock style={style} patch={patchStyle} setStyle={setStyle} />
      <CustomPostDialog
        key={customKey}
        open={customOpen}
        onOpenChange={setCustomOpen}
        initial={posts.length ? { ...posts[posts.length - 1], text: "", media: [], quoted: undefined, card: undefined } : undefined}
        onSubmit={(p) => {
          edit((ps) => [...ps, p]);
          setOriginal((o) => [...o, p]);
        }}
      />
    </div>
  );
}

function SlidePreview({ post, style, extras }: { post: Post; style: Parameters<typeof Preview>[0]["style"]; extras?: Parameters<typeof Preview>[0]["extras"] }) {
  return <Preview post={post} style={style} extras={extras} testId="slide-preview" className="w-full" />;
}
