import type { Post, PostSourceName, Thread } from "@/lib/post/types";

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface SourceContext {
  fetch: FetchFn;
  /** User's own X API v2 bearer token, if any. Never logged. */
  xBearerToken?: string;
  signal?: AbortSignal;
}

export interface PostSource {
  name: PostSourceName;
  /** Whether the source can be tried with the given context (e.g. has a token). */
  available(ctx: SourceContext): boolean;
  getPost(id: string, ctx: SourceContext): Promise<Post>;
  getThread?(id: string, ctx: SourceContext): Promise<Thread>;
}

export class SourceError extends Error {
  constructor(
    message: string,
    readonly source: PostSourceName,
    readonly status?: number,
    /** True when other sources are not worth trying (e.g. the post was deleted). */
    readonly fatal = false,
  ) {
    super(message);
    this.name = "SourceError";
  }
}
