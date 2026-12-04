export const MEDIA_HOSTS = ["pbs.twimg.com", "video.twimg.com", "abs.twimg.com", "ton.twimg.com", "abs-0.twimg.com"];

export function isAllowedMediaUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    return MEDIA_HOSTS.includes(u.hostname) ? u : null;
  } catch {
    return null;
  }
}
