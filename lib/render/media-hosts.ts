export const MEDIA_HOSTS = ["pbs.twimg.com", "video.twimg.com", "abs.twimg.com", "ton.twimg.com", "abs-0.twimg.com"];

export function isAllowedMediaUrlClient(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && MEDIA_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}
