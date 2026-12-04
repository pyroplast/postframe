/** Fixed one-minute window per key, in memory (single instance; resets on restart). */
const windows = new Map<string, { start: number; count: number }>();

export function rateLimit(key: string, limit = Number(process.env.API_RATE_LIMIT_PER_MINUTE ?? 60), now = Date.now()): { ok: boolean; limit: number; remaining: number; reset: number } {
  const start = Math.floor(now / 60_000) * 60_000;
  let w = windows.get(key);
  if (!w || w.start !== start) {
    w = { start, count: 0 };
    windows.set(key, w);
    if (windows.size > 10_000) for (const [k, v] of windows) if (v.start !== start) windows.delete(k);
  }
  w.count++;
  return { ok: w.count <= limit, limit, remaining: Math.max(0, limit - w.count), reset: Math.ceil((start + 60_000) / 1000) };
}

export function resetRateLimits(): void {
  windows.clear();
}
