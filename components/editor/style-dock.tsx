"use client";
import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { StyleOptions } from "@/lib/render/options";
import { SettingsPanel } from "./settings-panel";

/** Style settings: a right sidebar on desktop, a bottom sheet behind a floating button on phones. */
export function StyleDock({ style, patch, setStyle, top }: { style: StyleOptions; patch: (p: unknown) => void; setStyle: (s: StyleOptions) => void; top?: ReactNode }) {
  const panel = <SettingsPanel style={style} patch={patch} setStyle={setStyle} />;
  return (
    <>
      <aside className="hidden w-[360px] shrink-0 overflow-y-auto border-l lg:block lg:h-[calc(100dvh-3.5rem)]" aria-label="Style settings">
        {top}
        {panel}
      </aside>
      <Sheet>
        <SheetTrigger render={<Button className="fixed right-4 bottom-4 z-30 shadow-lg lg:hidden" data-testid="mobile-style-button" />}>
          <SlidersHorizontal /> Style
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
          <SheetHeader className="border-b">
            <SheetTitle>Style</SheetTitle>
          </SheetHeader>
          {top}
          {panel}
        </SheetContent>
      </Sheet>
    </>
  );
}
