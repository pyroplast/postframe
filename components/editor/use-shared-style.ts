"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_STYLE, mergeStyle, styleSchema, type StyleOptions } from "@/lib/render/options";
import { readJson, writeJson } from "@/lib/client/storage";
import { getDefaultPresetName, listPresets } from "@/lib/client/presets";

export const STYLE_KEY = "pf:style";

export function initialStyle(): StyleOptions {
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const saved = readJson<unknown>(STYLE_KEY, null);
  const parsedSaved = saved ? styleSchema.safeParse(saved) : null;
  if (parsedSaved?.success) return { ...parsedSaved.data, timeZone: tz };
  const def = getDefaultPresetName();
  const preset = def ? listPresets().find((p) => p.name === def) : undefined;
  return { ...(preset?.style ?? DEFAULT_STYLE), timeZone: tz };
}

/** The current style, shared by the editor, thread, bulk and video pages through localStorage. */
export function useSharedStyle() {
  const [style, setStyleState] = useState<StyleOptions>(DEFAULT_STYLE);
  const loaded = useRef(false);
  useEffect(() => {
    // Load persisted style after hydration to avoid an SSR mismatch (localStorage is client-only).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStyleState(initialStyle());
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (loaded.current) writeJson(STYLE_KEY, style);
  }, [style]);
  const patchStyle = useCallback((patch: unknown) => setStyleState((s) => mergeStyle(s, patch)), []);
  const setStyle = useCallback((s: StyleOptions) => setStyleState(s), []);
  return { style, patchStyle, setStyle };
}
