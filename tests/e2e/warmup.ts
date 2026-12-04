/**
 * Requests every page once before the tests so the dev server has compiled them;
 * otherwise the first test on each worker can time out while Turbopack compiles.
 */
export default async function warmup() {
  const base = `http://localhost:${process.env.E2E_PORT ?? 3000}`;
  for (const path of ["/", "/thread", "/bulk", "/video", "/settings", "/history", "/docs"]) {
    await fetch(base + path).catch(() => undefined);
  }
}
