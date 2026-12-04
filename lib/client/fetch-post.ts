"use client";
import type { Post, Thread } from "@/lib/post/types";
import { IS_STATIC, api } from "@/lib/runtime";
import { fetchPost as fetchDirect, fetchThread as fetchThreadDirect } from "@/lib/sources";
import { getXToken } from "./secrets";

export interface ClientFetchResult {
  post: Post;
  warnings: string[];
}

async function headers(): Promise<HeadersInit> {
  const token = await getXToken();
  return token ? { "x-postframe-x-token": token } : {};
}

/** Loads a post through the server (full features) or directly from the browser (static demo). */
export async function loadPost(ref: string): Promise<ClientFetchResult> {
  if (IS_STATIC) return fetchDirect(ref, { fetch: (u, i) => fetch(u, i) });
  const r = await fetch(api(`/api/post?url=${encodeURIComponent(ref)}`), { headers: await headers() });
  const j = (await r.json()) as ClientFetchResult & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

export async function loadThread(ref: string): Promise<Thread> {
  if (IS_STATIC) return fetchThreadDirect(ref, { fetch: (u, i) => fetch(u, i) });
  const r = await fetch(api(`/api/thread?url=${encodeURIComponent(ref)}`), { headers: await headers() });
  const j = (await r.json()) as Thread & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}
