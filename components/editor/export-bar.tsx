"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";
import { copyPngToClipboard, downloadBlob, exportBlob, type ExportFormat } from "@/lib/render/client";
import { exportFilename } from "@/lib/render/metadata";
import { recordHistory } from "@/lib/client/history";
import { cn } from "@/lib/utils";

const FORMATS: { value: ExportFormat; label: string; ext: string }[] = [
  { value: "png", label: "PNG", ext: "png" },
  { value: "jpeg", label: "JPEG", ext: "jpg" },
  { value: "webp", label: "WebP", ext: "webp" },
  { value: "svg", label: "SVG", ext: "svg" },
  { value: "html", label: "HTML", ext: "html" },
];

export function ExportBar({ post, style, patch, alt }: { post: Post; style: StyleOptions; patch: (p: unknown) => void; alt?: string }) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [busy, setBusy] = useState<"download" | "copy" | null>(null);

  async function download() {
    setBusy("download");
    try {
      const f = FORMATS.find((x) => x.value === format)!;
      const blob = await exportBlob(post, style, format, undefined, alt);
      const name = exportFilename(post, f.ext);
      downloadBlob(blob, name);
      void recordHistory({ kind: "image", post, format, filename: name });
    } catch (e) {
      toast.error("Export failed", { description: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    setBusy("copy");
    try {
      await copyPngToClipboard(post, style);
      toast.success("Image copied to clipboard");
    } catch (e) {
      toast.error("Copy failed", { description: (e as Error).message || "Your browser may not allow image clipboard access." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Export format" data-testid="format-select" className="h-9 rounded-lg border border-input bg-background px-2 text-sm" value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
        {FORMATS.map((f) => (
          <option key={f.value} value={f.value}>
            {f.label}
          </option>
        ))}
      </select>
      <div role="radiogroup" aria-label="Scale" className="flex rounded-lg bg-muted p-0.5">
        {([1, 2, 3] as const).map((s) => (
          <button
            key={s}
            role="radio"
            aria-checked={style.scale === s}
            onClick={() => patch({ scale: s })}
            className={cn("rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground", style.scale === s && "bg-background text-foreground shadow-sm")}
          >
            ×{s}
          </button>
        ))}
      </div>
      <Button onClick={download} disabled={!!busy} data-testid="download-button" className="h-9">
        {busy === "download" ? <Loader2 className="animate-spin" /> : <Download />} Download
      </Button>
      <Button variant="outline" onClick={copy} disabled={!!busy} className="h-9" aria-label="Copy image">
        {busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />} <span className="hidden sm:inline">Copy</span>
      </Button>
    </div>
  );
}
