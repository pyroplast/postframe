"use client";
import { useState } from "react";
import { X } from "lucide-react";
import { IS_STATIC } from "@/lib/runtime";

export function StaticBanner() {
  const [open, setOpen] = useState(true);
  if (!IS_STATIC || !open) return null;
  return (
    <div className="border-b bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="mx-auto flex max-w-[1600px] items-start gap-3 px-4 py-2 text-sm">
        <p className="flex-1">
          <strong>Static demo.</strong> Everything runs in your browser. Fetching posts works only where X allows browser requests (otherwise use a custom post),
          video uses ffmpeg.wasm, and AI uses browser-only connectors. The REST API, MCP server, history and server-side keys need a self-hosted instance.
        </p>
        <button aria-label="Dismiss" onClick={() => setOpen(false)} className="rounded p-1 hover:bg-amber-100 dark:hover:bg-amber-900">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
