"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, AlertTriangle } from "lucide-react";
import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";
import type { RenderExtras } from "@/lib/render/render-svg";
import { renderPreview } from "@/lib/render/client";
import { Badge } from "@/components/ui/badge";

/** Live preview: the exact SVG the exporter rasterizes, rendered in a worker. */
export function Preview({ post, style, extras, className = "", testId = "preview-img" }: { post: Post; style: StyleOptions; extras?: RenderExtras; className?: string; testId?: string }) {
  const [url, setUrl] = useState<string>();
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const gen = useRef(0);

  useEffect(() => {
    const my = ++gen.current;
    const t = setTimeout(() => {
      setBusy(true);
      renderPreview(post, style, extras)
        .then((r) => {
          if (my !== gen.current) return;
          const u = URL.createObjectURL(new Blob([r.svg], { type: "image/svg+xml" }));
          setUrl((old) => {
            if (old) URL.revokeObjectURL(old);
            return u;
          });
          setSize({ width: r.width, height: r.height });
          setError(undefined);
        })
        .catch((e: unknown) => my === gen.current && setError(e instanceof Error ? e.message : String(e)))
        .finally(() => my === gen.current && setBusy(false));
    }, 120);
    return () => clearTimeout(t);
  }, [post, style, extras]);

  const transparent = style.background.type === "none";
  return (
    <div className={`relative flex min-h-0 flex-1 flex-col items-center justify-center ${className}`}>
      <div className="absolute top-2 right-2 z-10 flex items-center gap-2">
        {post.isCustom ? <Badge variant="secondary" data-testid="custom-badge">Custom post</Badge> : null}
        {size ? (
          <Badge variant="outline" className="tabular-nums">
            {size.width * style.scale}×{size.height * style.scale}
          </Badge>
        ) : null}
        {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Rendering" /> : null}
      </div>
      {error ? (
        <div role="alert" className="flex max-w-md items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Rendering failed: {error}
        </div>
      ) : url ? (
        <img
          src={url}
          data-testid={testId}
          data-width={size?.width}
          data-height={size?.height}
          alt="Preview of the rendered post"
          className={`max-h-full max-w-full rounded-md object-contain shadow-sm ${transparent ? "bg-[conic-gradient(#ddd_25%,#fff_0_50%,#ddd_0_75%,#fff_0)] bg-[length:20px_20px]" : ""}`}
        />
      ) : (
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      )}
    </div>
  );
}
