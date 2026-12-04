"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";
import { useSharedStyle } from "./use-shared-style";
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
export function EditorProvider({ children }: { children: ReactNode }) {
  const [post, setPostState] = useState<Post>(SAMPLE_POST);
  const [original, setOriginal] = useState<Post>(SAMPLE_POST);
  const [warnings, setWarnings] = useState<string[]>([]);
  const { style, patchStyle, setStyle } = useSharedStyle();
  const [altText, setAltText] = useState("");

  const setPost = useCallback((p: Post, w: string[] = []) => {
    setPostState(p);
    setOriginal(p);
    setWarnings(w);
    setAltText("");
  }, []);
  const setDerivedPost = useCallback((p: Post) => setPostState(p), []);
  const resetToOriginal = useCallback(() => setPostState(original), [original]);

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
