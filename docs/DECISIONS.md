# Decisions

One line per non-obvious decision, newest last.

- Next.js 16.5 with `cacheComponents` turned off: the app is a client-heavy editor plus dynamic route handlers, so request-time rendering by default is simpler.
- shadcn/ui is the current "base-nova" style (built on Base UI, not Radix); native `<select>`/range inputs are used for dense settings because they work best on mobile.
- Syndication is tried first; when it returns a truncated long post and an X token is available, the X API result replaces it.
- Syndication only exposes a reply's parent, so threads are gathered by walking *up* from the given post; the UI tells users to paste the last post's URL, and `Thread.complete` is always false for this source.
- Real syndication responses are recorded for the text, photo, video, link-card and long-post fixtures; the 4-image, quote and 5-post-thread fixtures are synthetic but follow the exact payload shape (generator: `tests/fixtures/make-synthetic.mjs`), because no stable public examples could be fetched without rate limits.
- Entity offsets in the normalized `Post` are code points (not UTF-16 units), matching X's own convention, so emoji never shift highlights.
- The user's X bearer token travels per request in the `x-postframe-x-token` header to the stateless server routes (or comes from `X_BEARER_TOKEN`), and is never stored server-side.
- `/api/media` only proxies `https://` URLs on X media hosts (`pbs`, `video`, `abs`, `ton` `.twimg.com`) and forwards `Range` so videos can seek.
- Static demo build uses `pageExtensions: ["tsx"]` so every `route.ts` handler drops out of `output: "export"` without moving files.
