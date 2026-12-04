"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, Languages, Loader2, Palette, Type, Undo2, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useEditor } from "@/components/editor/editor-context";
import { Field, Section, Select, Toggle, inputCls } from "@/components/editor/controls";
import { formatUsage, runTask, useConnectors, type RunResult } from "@/lib/client/ai";
import { suggestionToPatch } from "@/lib/ai/tasks";
import type { TaskId } from "@/lib/ai/types";
import { renderPngBytes } from "@/lib/render/client";
import type { Post } from "@/lib/post/types";

function bytesToDataUri(bytes: Uint8Array, type: string): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

function usageLine(r: { usage: { inputTokens?: number; outputTokens?: number }; costUsd?: number; latencyMs: number; connector: { id: string } }) {
  return `${r.connector.id} · ${formatUsage(r)}`;
}

export function AiPanel() {
  const ed = useEditor();
  const { connectors, loading } = useConnectors();
  const [busy, setBusy] = useState<TaskId | null>(null);
  const [stream, setStream] = useState("");
  const abort = useRef<AbortController | null>(null);
  const [lang, setLang] = useState("English");
  const [platform, setPlatform] = useState<"instagram" | "tiktok" | "linkedin">("instagram");
  const [tone, setTone] = useState("friendly");
  const [hashtags, setHashtags] = useState(true);
  const [captions, setCaptions] = useState<RunResult<"caption"> | null>(null);
  const [lastUsage, setLastUsage] = useState<string>();
  const post = ed.post;

  if (!post) return null;
  const noModel = !loading && connectors.length === 0;

  async function go<T extends TaskId>(task: T, fn: (signal: AbortSignal) => Promise<RunResult<T>>, done: (r: RunResult<T>) => void) {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setBusy(task);
    setStream("");
    try {
      const r = await fn(ac.signal);
      done(r);
      setLastUsage(usageLine(r));
    } catch (e) {
      if (!ac.signal.aborted) toast.error("AI request failed", { description: (e as Error).message });
    } finally {
      if (abort.current === ac) {
        setBusy(null);
        setStream("");
      }
    }
  }

  const onText = (d: string) => setStream((s) => (s + d).slice(-400));

  const translate = (p: Post) =>
    go(
      "translate",
      (signal) => runTask("translate", { posts: [{ id: p.id, text: p.text, entities: p.entities }], targetLanguage: lang }, { onText, signal }),
      (r) => {
        const t = r.output.posts[0];
        ed.setDerivedPost({ ...p, text: t.text, entities: t.entities, translatedFrom: r.output.sourceLanguage });
        if (!ed.style.show.translatedLabel) ed.patchStyle({ show: { translatedLabel: true } });
      },
    );

  const caption = (p: Post) =>
    go(
      "caption",
      (signal) => runTask("caption", { text: p.text, author: p.author.name, handle: p.author.handle, platform, tone, hashtags }, { onText, signal }),
      (r) => setCaptions(r),
    );

  const alt = (p: Post) =>
    go(
      "alt-text",
      async (signal) => {
        const { png } = await renderPngBytes(p, { ...ed.style, scale: 1 });
        return runTask(
          "alt-text",
          {
            text: p.text,
            author: p.author.name,
            handle: p.author.handle,
            media: p.media.map((m) => m.alt || m.type),
            quoted: p.quoted ? `${p.quoted.author.name}: ${p.quoted.text}` : undefined,
            style: `a ${ed.style.theme} ${ed.style.layout} post card`,
            imageDataUri: bytesToDataUri(png, "image/png"),
          },
          { onText, signal },
        );
      },
      (r) => ed.setAltText(r.output.alt),
    );

  const styleSuggest = (p: Post) =>
    go(
      "style-suggestion",
      (signal) => runTask("style-suggestion", { text: p.text }, { onText, signal }),
      (r) => {
        ed.patchStyle(suggestionToPatch(r.output));
        if (r.output.reason) toast.success("Style applied", { description: r.output.reason });
      },
    );

  return (
    <Section title="AI assist" defaultOpen>
      {noModel ? (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3 text-sm" data-testid="ai-connect">
          <p className="text-muted-foreground">AI features use your own model: a hosted provider with your key, or a local one like Ollama.</p>
          <Link href="/settings" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}>
            Connect a model in Settings
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Field label="Translate to">
            <div className="flex gap-2">
              <input className={inputCls} value={lang} onChange={(e) => setLang(e.target.value)} list="pf-langs" aria-label="Target language" />
              <datalist id="pf-langs">
                {["English", "Spanish", "French", "German", "Portuguese", "Italian", "Japanese", "Korean", "Chinese (Simplified)", "Arabic", "Hindi", "Turkish", "Ukrainian", "Indonesian"].map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
              <Button variant="outline" className="h-9" disabled={busy !== null || !lang.trim()} onClick={() => translate(ed.original ?? post)} data-testid="ai-translate">
                {busy === "translate" ? <Loader2 className="animate-spin" /> : <Languages />} Go
              </Button>
            </div>
          </Field>
          {post.translatedFrom ? (
            <Button variant="ghost" size="sm" className="self-start" onClick={ed.resetToOriginal}>
              <Undo2 /> Show original
            </Button>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <Select label="Caption for" value={platform} onChange={(v) => setPlatform(v as typeof platform)} options={[{ value: "instagram", label: "Instagram" }, { value: "tiktok", label: "TikTok" }, { value: "linkedin", label: "LinkedIn" }]} />
            <Field label="Tone">
              <input className={inputCls} value={tone} onChange={(e) => setTone(e.target.value)} />
            </Field>
          </div>
          <Toggle label="Include hashtags" checked={hashtags} onChange={setHashtags} />
          <Button variant="outline" disabled={busy !== null} onClick={() => caption(post)} data-testid="ai-caption">
            {busy === "caption" ? <Loader2 className="animate-spin" /> : <Type />} Write 3 captions
          </Button>
          {captions ? (
            <div className="flex flex-col gap-2" data-testid="ai-captions">
              {captions.output.variants.map((v, i) => {
                const full = [v.caption, v.hashtags.join(" ")].filter(Boolean).join("\n\n");
                return (
                  <div key={i} className="rounded-md border p-2 text-sm">
                    <p className="whitespace-pre-wrap">{full}</p>
                    <Button
                      size="xs"
                      variant="ghost"
                      className="mt-1"
                      onClick={async () => {
                        await navigator.clipboard.writeText(full);
                        toast.success("Caption copied");
                      }}
                    >
                      <Copy /> Copy
                    </Button>
                  </div>
                );
              })}
              <Button size="xs" variant="ghost" className="self-start" onClick={() => setCaptions(null)}>
                <X /> Clear
              </Button>
            </div>
          ) : null}

          <Button variant="outline" disabled={busy !== null} onClick={() => alt(post)} data-testid="ai-alt">
            {busy === "alt-text" ? <Loader2 className="animate-spin" /> : <Type />} Generate alt text
          </Button>
          {ed.altText ? (
            <Field label="Alt text (embedded in PNG/JPEG/WebP metadata and the HTML snippet)">
              <textarea className={`${inputCls} h-24 py-1.5`} value={ed.altText} onChange={(e) => ed.setAltText(e.target.value)} data-testid="ai-alt-text" />
            </Field>
          ) : null}

          <Button variant="outline" disabled={busy !== null} onClick={() => styleSuggest(post)} data-testid="ai-style">
            {busy === "style-suggestion" ? <Loader2 className="animate-spin" /> : <Palette />} Suggest a style
          </Button>

          {busy ? (
            <div className="flex items-start gap-2 rounded-md bg-muted p-2 text-xs text-muted-foreground">
              <p className="line-clamp-4 flex-1 font-mono break-all">{stream || "Waiting for the model…"}</p>
              <Button size="xs" variant="ghost" onClick={() => abort.current?.abort()}>
                Stop
              </Button>
            </div>
          ) : null}
          {lastUsage ? (
            <p className="text-xs text-muted-foreground" data-testid="ai-usage">
              {lastUsage}
            </p>
          ) : null}
        </div>
      )}
    </Section>
  );
}
