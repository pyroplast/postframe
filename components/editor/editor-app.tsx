"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SlidersHorizontal, Undo2, PenLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { loadPost } from "@/lib/client/fetch-post";
import { EditorProvider, useEditor } from "./editor-context";
import { UrlBar } from "./url-bar";
import { Preview } from "./preview";
import { SettingsPanel } from "./settings-panel";
import { ExportBar } from "./export-bar";
import { CustomPostDialog } from "./custom-post-dialog";
import { AiPanel } from "@/components/ai/ai-panel";

function Editor() {
  const ed = useEditor();
  const params = useSearchParams();
  const [customOpen, setCustomOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState<typeof ed.post | undefined>();
  const [customKey, setCustomKey] = useState(0);
  const initialUrl = params.get("url") ?? "";

  useEffect(() => {
    // Deep link (browser extension, docs): /?url=https://x.com/…
    if (!initialUrl) return;
    loadPost(initialUrl)
      .then((r) => ed.setPost(r.post, r.warnings))
      .catch((e: Error) => toast.error("Could not load that post", { description: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  useEffect(() => {
    // Read-only hook for end-to-end tests and power users (inspect what will be exported).
    window.__postframe = { post: ed.post, style: ed.style };
  }, [ed.post, ed.style]);

  const panel = <SettingsPanel style={ed.style} patch={ed.patchStyle} setStyle={ed.setStyle} />;

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:flex-row lg:overflow-hidden" style={{ minHeight: "calc(100dvh - 3.5rem)" }}>
      <section className="flex min-w-0 flex-1 flex-col gap-3 p-4 lg:h-[calc(100dvh-3.5rem)]">
        <UrlBar
          initial={initialUrl}
          onLoaded={(p, w) => ed.setPost(p, w)}
          onCustom={() => {
            setCustomFrom(undefined);
            setCustomKey((k) => k + 1);
            setCustomOpen(true);
          }}
        />
        {ed.warnings.length ? (
          <ul className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            {ed.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}
        <div className="flex min-h-[320px] flex-1 flex-col rounded-2xl border bg-muted/30 p-3 sm:p-6">
          <Preview post={ed.post} style={ed.style} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ExportBar post={ed.post} style={ed.style} patch={ed.patchStyle} alt={ed.altText} />
          <div className="flex items-center gap-2">
            {ed.post !== ed.original ? (
              <Button variant="ghost" size="sm" onClick={ed.resetToOriginal}>
                <Undo2 /> Original
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCustomFrom(ed.post);
                setCustomKey((k) => k + 1);
                setCustomOpen(true);
              }}
            >
              <PenLine /> Edit as custom
            </Button>
            <Sheet>
              <SheetTrigger render={<Button variant="secondary" size="sm" className="lg:hidden" data-testid="mobile-style-button" />}>
                <SlidersHorizontal /> Style
              </SheetTrigger>
              <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto p-0">
                <SheetHeader className="border-b">
                  <SheetTitle>Style</SheetTitle>
                </SheetHeader>
                <AiPanel />
                {panel}
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </section>
      <aside className="hidden w-[360px] shrink-0 overflow-y-auto border-l lg:block lg:h-[calc(100dvh-3.5rem)]" aria-label="Style settings">
        <AiPanel />
        {panel}
      </aside>
      <CustomPostDialog key={customKey} open={customOpen} onOpenChange={setCustomOpen} initial={customFrom} onSubmit={(p) => ed.setPost(p)} />
    </div>
  );
}

export function EditorApp() {
  return (
    <EditorProvider>
      <Editor />
    </EditorProvider>
  );
}
