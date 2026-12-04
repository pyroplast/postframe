"use client";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2, PenLine, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseManyRefs } from "@/lib/sources/parse-input";
import { loadPost } from "@/lib/client/fetch-post";
import type { Post } from "@/lib/post/types";

export function UrlBar({ onLoaded, onCustom, initial = "" }: { onLoaded: (p: Post, warnings: string[]) => void; onCustom: () => void; initial?: string }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const { refs, invalid } = parseManyRefs(value);
    if (refs.length === 0) {
      setError(invalid.length ? "That doesn't look like a post URL or ID." : "Paste a post URL first.");
      return;
    }
    if (refs.length > 1) toast.info(`Loaded the first of ${refs.length} links. Use Bulk mode to render them all.`);
    setBusy(true);
    setError(undefined);
    try {
      const r = await loadPost(refs[0].input);
      onLoaded(r.post, r.warnings);
      for (const w of r.warnings.filter((x) => !x.includes(":") || x.startsWith("This"))) toast.warning(w);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <input
          data-testid="url-input"
          aria-label="Post URL or ID"
          className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-4 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          placeholder="Paste a post link, e.g. https://x.com/user/status/123…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode="url"
          autoComplete="off"
        />
        <Button type="submit" className="h-11 px-4" disabled={busy} data-testid="load-button">
          {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          <span className="hidden sm:inline">Load</span>
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={onCustom} data-testid="custom-button" aria-label="Custom post">
          <PenLine /> <span className="hidden sm:inline">Custom</span>
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}{" "}
          <button type="button" className="underline" onClick={onCustom}>
            Type it in manually instead
          </button>
        </p>
      ) : null}
    </form>
  );
}
