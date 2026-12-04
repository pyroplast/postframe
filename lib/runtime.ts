/** Runtime mode helpers shared by client code. */
export const IS_STATIC = process.env.NEXT_PUBLIC_POSTFRAME_STATIC === "1";
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function asset(path: string): string {
  return `${BASE_PATH}${path.startsWith("/") ? path : `/${path}`}`;
}

/** URL of a same-origin API route (never used in the static build). */
export function api(path: string): string {
  return asset(path);
}
