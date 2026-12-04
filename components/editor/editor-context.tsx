"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Post } from "@/lib/post/types";
import { DEFAULT_STYLE, mergeStyle, styleSchema, type StyleOptions } from "@/lib/render/options";
import { readJson, writeJson } from "@/lib/client/storage";
import { getDefaultPresetName, listPresets } from "@/lib/client/presets";
import { SAMPLE_POST } from "./sample-post";

interface EditorState {
  post: Post;
  /** The post as fetched, before translation or other AI edits. */
  original: Post;
  warnings: string[];
  style: StyleOptions;
  setPost: (p: Post, warnings?: string[]) => void;
  /** Replace text etc. without forgetting the original (translations). */
  setDerivedPost: (p: Post) => void;
  resetToOriginal: () => void;
  patchStyle: (patch: unknown) => void;
  setStyle: (s: StyleOptions) => void;
  altText: string;
  setAltText: (s: string) => void;
}

const Ctx = createContext<EditorState | null>(null);
const STYLE_KEY = "pf:style";

function initialStyle(): StyleOptions {
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const saved = readJson<unknown>(STYLE_KEY, null);
  const parsedSaved = saved ? styleSchema.safeParse(saved) : null;
  if (parsedSaved?.success) return { ...parsedSaved.data, timeZone: tz };
  const def = getDefaultPresetName();
  const preset = def ? listPresets().find((p) => p.name === def) : undefined;
  return { ...(preset?.style ?? DEFAULT_STYLE), timeZone: tz };
}

export function EditorProvider({ children }: { children: ReactNode }) {
  const [post, setPostState] = useState<Post>(SAMPLE_POST);
  const [original, setOriginal] = useState<Post>(SAMPLE_POST);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [style, setStyleState] = useState<StyleOptions>(DEFAULT_STYLE);
  const [altText, setAltText] = useState("");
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

  const setPost = useCallback((p: Post, w: string[] = []) => {
    setPostState(p);
    setOriginal(p);
    setWarnings(w);
    setAltText("");
  }, []);
  const setDerivedPost = useCallback((p: Post) => setPostState(p), []);
  const resetToOriginal = useCallback(() => setPostState(original), [original]);
  const patchStyle = useCallback((patch: unknown) => setStyleState((s) => mergeStyle(s, patch)), []);
  const setStyle = useCallback((s: StyleOptions) => setStyleState(s), []);

  const value = useMemo(
    () => ({ post, original, warnings, style, setPost, setDerivedPost, resetToOriginal, patchStyle, setStyle, altText, setAltText }),
    [post, original, warnings, style, setPost, setDerivedPost, resetToOriginal, patchStyle, setStyle, altText],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useEditor(): EditorState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useEditor must be used inside EditorProvider");
  return v;
}
