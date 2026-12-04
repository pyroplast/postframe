import { MEDIA_HOSTS } from "@/lib/render/media-hosts";

export { MEDIA_HOSTS };

export function isAllowedMediaUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    return MEDIA_HOSTS.includes(u.hostname) ? u : null;
  } catch {
    return null;
  }
}
