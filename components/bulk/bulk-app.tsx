"use client";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { CheckCircle2, CircleDashed, Download, Loader2, Play, RotateCcw, Square, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseManyRefs } from "@/lib/sources/parse-input";
import { loadPost } from "@/lib/client/fetch-post";
import { listPresets } from "@/lib/client/presets";
import { useSharedStyle } from "@/components/editor/use-shared-style";
import { Field, inputCls } from "@/components/editor/controls";
import { downloadBlob, exportBlob } from "@/lib/render/client";
import { exportFilename } from "@/lib/render/metadata";
import { buildZip, runQueue } from "@/lib/thread/package";
import type { StyleOptions } from "@/lib/render/options";
import { recordHistory } from "@/lib/client/history";
import type { Post } from "@/lib/post/types";

export const BULK_LIMIT = 50;
const CONCURRENCY = 3;
const EXT: Record<"png" | "jpeg" | "webp", string> = { png: "png", jpeg: "jpg", webp: "webp" };

type Row = { input: string; id: string; status: "pending" | "working" | "done" | "failed"; error?: string; file?: { name: string; data: Uint8Array }; post?: Post };

export function BulkApp() {
  const { style: current } = useSharedStyle();
  const [text, setText] = useState("");
  const [presetName, setPresetName] = useState("");
  const [format, setFormat] = useState<"png" | "jpeg" | "webp">("png");
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const abort = useRef<AbortController | null>(null);
  // Presets live in localStorage; read them after hydration without a mismatch.
  const presetsRaw = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem("pf:presets") ?? "",
    () => "",
  );
  const presets = useMemo(() => (presetsRaw ? listPresets() : []), [presetsRaw]);
  const parsed = useMemo(() => parseManyRefs(text), [text]);
  const over = parsed.refs.length > BULK_LIMIT;

  const style = (): StyleOptions => presets.find((p) => p.name === presetName)?.style ?? current;

  async function run(only?: Row[]) {
    const st = style();
    const start: Row[] = only ?? parsed.refs.slice(0, BULK_LIMIT).map((r) => ({ input: r.input, id: r.id, status: "pending" as const }));
    const ids = new Set(start.map((r) => r.id));
    const base = only ? rows.map((r) => (ids.has(r.id) ? { ...r, status: "pending" as const, error: undefined } : r)) : start;
    setRows(base);
    setRunning(true);
    const ac = new AbortController();
    abort.current = ac;
    const update = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    await runQueue(
      start,
      CONCURRENCY,
      async (row) => {
        update(row.id, { status: "working" });
        try {
          const { post } = await loadPost(row.input);
          const blob = await exportBlob(post, st, format);
          const file = { name: exportFilename(post, EXT[format]), data: new Uint8Array(await blob.arrayBuffer()) };
          update(row.id, { status: "done", file, post });
        } catch (e) {
          update(row.id, { status: "failed", error: (e as Error).message });
          throw e;
        }
      },
      undefined,
      ac.signal,
    );
    setRows((rs) => rs.map((r) => (r.status === "pending" || r.status === "working" ? { ...r, status: "failed", error: "Cancelled" } : r)));
    setRunning(false);
  }

  async function downloadZip() {
    const ok = rows.filter((r) => r.file);
    const failed = rows.filter((r) => r.status === "failed");
    const files = ok.map((r) => r.file!);
    const sources = ok.map((r) => `${r.file!.name}\t${r.post?.isCustom ? "custom post" : r.post?.url}`).join("\n");
    files.push({ name: "SOURCES.txt", data: new TextEncoder().encode(`Rendered with PostFrame. Original posts:\n${sources}\n`) });
    if (failed.length) files.push({ name: "FAILED.txt", data: new TextEncoder().encode(failed.map((r) => `${r.input}\t${r.error}`).join("\n") + "\n") });
    const zip = await buildZip(files);
    const name = `postframe_bulk_${new Date().toISOString().slice(0, 10)}_${ok.length}.zip`;
    downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), name);
    if (ok[0]?.post) void recordHistory({ kind: "zip", post: ok[0].post, format: "zip", filename: name });
    toast.success(`Downloaded ${ok.length} image${ok.length === 1 ? "" : "s"}`);
  }

  const done = rows.filter((r) => r.status === "done").length;
  const failed = rows.filter((r) => r.status === "failed");
  const finished = rows.filter((r) => r.status === "done" || r.status === "failed").length;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 pb-16">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Bulk export</h1>
        <p className="text-sm text-muted-foreground">Paste up to {BULK_LIMIT} post links, pick a preset, and get one ZIP. Failures are listed with the reason and included in the ZIP as FAILED.txt.</p>
      </div>
      <Field label="Post links or IDs (one per line, or separated by spaces/commas)">
        <textarea className={`${inputCls} h-40 py-2 font-mono text-xs`} value={text} onChange={(e) => setText(e.target.value)} placeholder={"https://x.com/user/status/123…\nhttps://twitter.com/other/status/456…"} data-testid="bulk-input" />
      </Field>
      <p className="text-xs text-muted-foreground" data-testid="bulk-count">
        {parsed.refs.length} post{parsed.refs.length === 1 ? "" : "s"}
        {parsed.invalid.length ? ` · ${parsed.invalid.length} not recognised: ${parsed.invalid.slice(0, 3).join(", ")}${parsed.invalid.length > 3 ? "…" : ""}` : ""}
        {over ? ` · only the first ${BULK_LIMIT} will be rendered` : ""}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Preset">
          <select className={inputCls} value={presetName} onChange={(e) => setPresetName(e.target.value)} data-testid="bulk-preset">
            <option value="">Current editor style</option>
            {presets.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Format">
          <select className={inputCls} value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
            <option value="png">PNG</option>
            <option value="jpeg">JPEG</option>
            <option value="webp">WebP</option>
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <Button variant="outline" onClick={() => abort.current?.abort()}>
            <Square /> Stop
          </Button>
        ) : (
          <Button onClick={() => run()} disabled={parsed.refs.length === 0} data-testid="bulk-start">
            <Play /> Render {Math.min(parsed.refs.length, BULK_LIMIT) || ""}
          </Button>
        )}
        {!running && done > 0 ? (
          <Button variant="outline" onClick={downloadZip} data-testid="bulk-download">
            <Download /> Download ZIP ({done})
          </Button>
        ) : null}
        {!running && failed.length > 0 ? (
          <Button variant="ghost" onClick={() => run(failed)}>
            <RotateCcw /> Retry failed
          </Button>
        ) : null}
        {rows.length ? (
          <span className="text-sm text-muted-foreground" data-testid="bulk-progress">
            {finished} of {rows.length} · {done} done · {failed.length} failed
          </span>
        ) : null}
      </div>
      {rows.length ? (
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={finished}>
          <div className="h-full bg-primary transition-all" style={{ width: `${(finished / rows.length) * 100}%` }} />
        </div>
      ) : null}
      <ul className="flex flex-col divide-y rounded-lg border" data-testid="bulk-rows">
        {rows.map((r) => (
          <li key={r.id} className="flex items-start gap-2 px-3 py-2 text-sm" data-status={r.status}>
            {r.status === "done" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : r.status === "failed" ? <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" /> : r.status === "working" ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-xs">{r.input}</p>
              {r.error ? <p className="text-xs text-destructive">{r.error}</p> : null}
              {r.file ? <p className="text-xs text-muted-foreground">{r.file.name}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
