"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { IS_STATIC, api } from "@/lib/runtime";

interface Item {
  id: number;
  createdAt: string;
  source: "browser" | "api";
  kind: string;
  format: string;
  filename: string;
  postUrl: string;
  handle: string;
  isCustom: boolean;
  hasFile: boolean;
  bytes: number | null;
}

export function HistoryApp() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    try {
      const r = await fetch(api("/api/history"));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setItems(((await r.json()) as { items: Item[] }).items);
      setError(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // Fetch on mount; state is set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!IS_STATIC) void load();
  }, [load]);

  if (IS_STATIC)
    return (
      <div className="mx-auto max-w-3xl p-4">
        <h1 className="text-2xl font-semibold tracking-tight">History</h1>
        <p className="mt-2 text-sm text-muted-foreground">History is stored in the self-hosted app&apos;s SQLite database, so it isn&apos;t available in the static demo.</p>
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 pb-16">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">History</h1>
          <p className="text-sm text-muted-foreground">Exports from this browser (details only) and API renders (files kept in data/outputs or S3).</p>
        </div>
        <Button variant="outline" size="sm" onClick={load}>
          <RefreshCw /> Refresh
        </Button>
      </div>
      {error ? <p className="text-sm text-destructive">Could not load history: {error}</p> : null}
      {items?.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nothing yet. Exports and API renders show up here.</p> : null}
      <ul className="flex flex-col divide-y rounded-lg border" data-testid="history-list">
        {(items ?? []).map((h) => (
          <li key={h.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{h.filename}</p>
              <p className="truncate text-xs text-muted-foreground">
                {new Date(h.createdAt).toLocaleString()} · @{h.handle} · {h.kind} · {h.format}
                {h.bytes ? ` · ${Math.round(h.bytes / 1024)} KB` : ""}
              </p>
            </div>
            <Badge variant="outline">{h.source === "api" ? "API" : "browser"}</Badge>
            {h.isCustom ? <Badge variant="secondary">custom post</Badge> : null}
            {h.postUrl ? (
              <a className="text-muted-foreground hover:text-foreground" href={h.postUrl} target="_blank" rel="noreferrer" aria-label="Open original post">
                <ExternalLink className="size-4" />
              </a>
            ) : null}
            {h.hasFile ? (
              <a className="text-muted-foreground hover:text-foreground" href={api(`/api/history/${h.id}/file`)} aria-label={`Download ${h.filename}`}>
                <Download className="size-4" />
              </a>
            ) : null}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Delete"
              onClick={async () => {
                const r = await fetch(api(`/api/history?id=${h.id}`), { method: "DELETE" });
                if (r.ok) setItems((xs) => (xs ?? []).filter((x) => x.id !== h.id));
                else toast.error("Could not delete");
              }}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
