"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { Post, VerifiedType } from "@/lib/post/types";
import { buildCustomPost } from "@/lib/sources/manual";
import { Field, inputCls } from "./controls";

interface Draft {
  name: string;
  handle: string;
  avatarUrl?: string;
  verified: VerifiedType;
  text: string;
  createdAt: string;
  replies: string;
  reposts: string;
  likes: string;
  views: string;
  bookmarks: string;
  media: { url: string; width: number; height: number }[];
}

function fromPost(p?: Post): Draft {
  const local = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  return {
    name: p?.author.name ?? "",
    handle: p?.author.handle ?? "",
    avatarUrl: p?.author.avatarUrl,
    verified: p?.author.verified ?? "none",
    text: p?.text ?? "",
    createdAt: local(p?.createdAt ?? new Date().toISOString()),
    replies: String(p?.metrics.replies ?? ""),
    reposts: String(p?.metrics.reposts ?? ""),
    likes: String(p?.metrics.likes ?? ""),
    views: String(p?.metrics.views ?? ""),
    bookmarks: String(p?.metrics.bookmarks ?? ""),
    media: (p?.media ?? []).filter((m) => m.type === "photo").map((m) => ({ url: m.url, width: m.width, height: m.height })),
  };
}

const num = (s: string) => (s.trim() === "" ? undefined : Math.max(0, Math.round(Number(s.replace(/[^\d]/g, "")) || 0)));

async function readImage(f: File): Promise<{ url: string; width: number; height: number }> {
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
  const bmp = await createImageBitmap(f);
  return { url, width: bmp.width, height: bmp.height };
}

/** Manual mode: the user types the post. Always labelled "custom post" in the UI and exported metadata. */
export function CustomPostDialog({ open, onOpenChange, initial, onSubmit }: { open: boolean; onOpenChange: (o: boolean) => void; initial?: Post; onSubmit: (p: Post) => void }) {
  const [d, setD] = useState<Draft>(() => fromPost(initial));
  const avatarRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  function submit() {
    try {
      const post = buildCustomPost({
        name: d.name.trim() || "Anonymous",
        handle: d.handle.trim() || "anonymous",
        avatarUrl: d.avatarUrl || undefined,
        verified: d.verified,
        text: d.text,
        createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : undefined,
        metrics: { replies: num(d.replies), reposts: num(d.reposts), likes: num(d.likes), views: num(d.views), bookmarks: num(d.bookmarks) },
        media: d.media.map((m) => ({ type: "photo" as const, ...m })),
      });
      onSubmit(post);
      onOpenChange(false);
    } catch (e) {
      toast.error("Check the form", { description: (e as Error).message });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Custom post</DialogTitle>
          <DialogDescription>Type the content yourself. The result is labelled as a custom post in the editor and in the exported file&apos;s metadata, so nobody mistakes it for a real screenshot.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3" data-testid="custom-form">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => avatarRef.current?.click()} className="size-14 shrink-0 overflow-hidden rounded-full border bg-muted" aria-label="Upload avatar">
              {d.avatarUrl ? <img src={d.avatarUrl} alt="" className="size-full object-cover" /> : <ImagePlus className="m-auto size-5 text-muted-foreground" />}
            </button>
            <input ref={avatarRef} type="file" accept="image/*" className="hidden" onChange={async (e) => e.target.files?.[0] && set({ avatarUrl: (await readImage(e.target.files[0])).url })} />
            <div className="grid flex-1 grid-cols-2 gap-2">
              <Field label="Name">
                <input className={inputCls} value={d.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} name="name" />
              </Field>
              <Field label="Handle">
                <input className={inputCls} value={d.handle} maxLength={30} onChange={(e) => set({ handle: e.target.value })} name="handle" />
              </Field>
            </div>
          </div>
          <Field label="Badge">
            <select className={inputCls} value={d.verified} onChange={(e) => set({ verified: e.target.value as VerifiedType })}>
              <option value="none">None</option>
              <option value="blue">Blue</option>
              <option value="business">Business (gold)</option>
              <option value="government">Government (grey)</option>
            </select>
          </Field>
          <Field label="Text">
            <Textarea rows={6} value={d.text} onChange={(e) => set({ text: e.target.value })} name="text" placeholder="What did they say?" />
          </Field>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              {d.media.map((m, i) => (
                <div key={i} className="relative size-16 overflow-hidden rounded border">
                  <img src={m.url} alt="" className="size-full object-cover" />
                  <button className="absolute top-0.5 right-0.5 rounded bg-black/60 p-0.5 text-white" aria-label="Remove image" onClick={() => set({ media: d.media.filter((_, j) => j !== i) })}>
                    <X className="size-3" />
                  </button>
                </div>
              ))}
              {d.media.length < 4 ? (
                <Button variant="outline" size="sm" className="h-16" onClick={() => mediaRef.current?.click()}>
                  <ImagePlus /> Add image
                </Button>
              ) : null}
            </div>
            <input
              ref={mediaRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = Array.from(e.target.files ?? []).slice(0, 4 - d.media.length);
                const imgs = await Promise.all(files.map(readImage));
                set({ media: [...d.media, ...imgs] });
                e.target.value = "";
              }}
            />
          </div>
          <Field label="Date and time">
            <input type="datetime-local" className={inputCls} value={d.createdAt} onChange={(e) => set({ createdAt: e.target.value })} />
          </Field>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {(["replies", "reposts", "likes", "views", "bookmarks"] as const).map((k) => (
              <Field key={k} label={k[0].toUpperCase() + k.slice(1)}>
                <input className={inputCls} inputMode="numeric" value={d[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<Draft>)} />
              </Field>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} data-testid="custom-submit">
            Use custom post
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
