import type { Post } from "@/lib/post/types";
import type { StyleOptions } from "@/lib/render/options";

declare global {
  interface Window {
    __postframe?: { post: Post; style: StyleOptions; [k: string]: unknown };
    __postframeThread?: { posts: Post[]; style: StyleOptions };
  }
}
export {};
