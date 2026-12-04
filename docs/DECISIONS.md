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
- Preview and export use the same pipeline: satori turns the card into SVG (text as paths) in a Web Worker, and resvg (resvg-js on the server, resvg-wasm in the browser) rasterizes it, so the browser and server PNGs are pixel-identical (the e2e test measures 0 differing pixels).
- Font subsets are registered under unique family names ("Inter latin", "Inter cyrillic", …) because satori keeps only one font per name/weight.
- CJK, Thai and Indic glyphs are loaded on demand from Fontsource's unicode-range TTF subsets (CORS-enabled), on both server (cached in `data/font-cache`) and browser, so both sides use identical font files.
- Color emoji come from Google's Noto Emoji artwork via `@iconify-json/noto` (Apache-2.0): served by `/api/emoji/:key` in self-hosted mode and by the public Iconify API in the static demo, with the monochrome Noto Emoji font as the offline fallback.
- Satori defaults to content-box sizing, so the card sets `boxSizing: "border-box"` explicitly.
- Fixed output sizes scale the card up with the canvas (max 1.8×) and then shrink the font until the content fits, instead of cropping.
- Timestamps are formatted with the browser's IANA time zone, which is stored in the style, so server renders print the same time as the preview.
- Images are normalized to ≤1600 px JPEG/PNG data URIs before rendering (sharp on the server, OffscreenCanvas in the browser) because resvg cannot decode WebP/AVIF.
- Export metadata: PNG gets iTXt chunks (Title, Author, Source, Comment), JPEG a COM segment (browser) or EXIF (server), WebP EXIF on server only, SVG `<metadata>`, HTML a caption link. Custom posts are labelled "Custom post … not a real screenshot".
- Background/logo images from arbitrary URLs go through `/api/image`, which only fetches https URLs that don't resolve to private addresses.
- Unsplash search runs directly from the browser with the user's own access key (Unsplash allows CORS) and reports downloads per their API guidelines.
- `@next/next/no-img-element` is off: previews and card images are data:/blob: URLs that next/image can't optimize.
- Verified badges are an original design (rotated rounded square + circle with check) in blue, gold and grey.
