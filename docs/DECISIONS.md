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

## Phase 3 (BYOM AI)

- AI calls use the Vercel AI SDK (`ai` v7 + `@ai-sdk/*` providers); one `ModelConnector` shape covers every provider, with `createOpenAICompatible` for Ollama/LM Studio/vLLM/LiteLLM/Azure.
- Browser-direct calls are used where the provider allows CORS (Anthropic via its `anthropic-dangerous-direct-browser-access` header, OpenAI, Gemini, OpenRouter, local endpoints); Mistral and Groq go through the stateless relay.
- The vault uses PBKDF2-SHA256 with 310 000 iterations and AES-GCM; the connector list without keys is kept in plain localStorage so the UI can show connectors while locked.
- Vault unlock lasts for the page's lifetime (memory only); a reload asks for the passphrase again when a key is needed.
- Server connectors from `.env` get ids `server:<provider>` and are referenced by id, so their keys never leave the server.
- Entities are replaced by ⟦n⟧ tokens before translation and restored afterwards; output missing or duplicating a token counts as invalid and is retried with feedback (max 3 attempts).
- Every task asks for JSON and is validated with Zod; invalid output is retried with the validation error appended, independently of transport retries (`maxRetries: 2`).
- Alt text sends a ×1 PNG of the current card only when the connector is marked vision-capable; otherwise it describes from text and media metadata.
- Cost is estimated from `lib/ai/prices.ts` by longest model-id prefix; unknown and local models show tokens only.
- The e2e test uses a stub OpenAI-compatible HTTP server (`tests/helpers/stub-openai.ts`) instead of a real model so it runs offline and deterministically.
- Streaming errors are captured from `streamText`'s `onError` and rethrown so users see the provider's message, not "No output generated".

## Phase 4 (threads, carousels, bulk)

- Thread composition (`lib/thread/compose.ts`) and packaging (`lib/thread/package.ts`: pdf-lib, JSZip, a small concurrency queue) are plain TypeScript, shared by the browser and, later, the REST API.
- Default carousel plan is one post per slide; the fit-to-slide renderer shrinks long posts instead of splitting them. AI planning can split or merge posts.
- When an AI plan splits a post, media stay on its first piece and quotes/link cards on its last; entities in planned text are re-detected.
- Carousels need a fixed size, so an "auto" style becomes Instagram portrait (1080×1350) for carousel and PDF exports; the tall image always uses auto height.
- PDF pages are sized from the slide (1 CSS px = 0.75 pt) and embed the PNG; title, author, subject and keywords carry the source link.
- The end card is titled "In short" with the summary below; the cover uses the thread's first author line.
- Bulk renders in the browser (3 at a time) so it works in the static demo too, and includes `SOURCES.txt` and `FAILED.txt` in the ZIP.
- Thread, bulk and editor share one style through `pf:style` (`useSharedStyle`).

## Phase 5 (video)

- Videos are composed by ffmpeg filter graphs from a few rendered PNGs (background, transparent card, subtitle frames), not by rendering every frame: fast on the server and feasible in ffmpeg.wasm.
- The ffmpeg arguments are built by one pure function (`lib/video/plan.ts`) and run either by native ffmpeg in a temp dir or by ffmpeg.wasm, so both paths produce the same video.
- Typewriter uses up to 36 card states fed through the concat demuxer; hidden text is laid out but transparent (`reveal`), so the card never jumps or re-wraps.
- Subtitles are rendered by satori (same fonts, emoji, RTL and CJK as the cards) into one image track via the concat demuxer, instead of libass, so they look identical everywhere.
- Zoom scales the background per frame (`scale … eval=frame` + crop); drift pans a 1.3× background along an ellipse.
- With an embedded post video, the card is drawn without media at natural height and the video is placed under it, scaled to the card width; the post's audio is kept and mixed with music (`amix`, no normalization).
- Transcription: OpenAI/Groq/OpenAI-compatible use `/audio/transcriptions` (verbose_json segments); Gemini returns SRT from an audio file part; other providers ask for an `.srt` upload. A per-connector `transcriptionModel` and a "Transcription" task assignment choose the model.
- `/api/ai/transcribe` is a stateless relay like `/api/ai`; `/api/video/audio` extracts a 16 kHz mono MP3 from an allowlisted X video for transcription.
- ffmpeg.wasm's ESM wrapper is copied to `public/vendor/ffmpeg` on install and imported at runtime, because Turbopack can't bundle its dynamic worker URL; the core (≈30 MB) comes from jsDelivr.
- The static demo downloads post videos directly from video.twimg.com, which sends CORS headers.
- The Phase 5 test renders a 5 s fixture video and checks it with `ffprobe-static` (codec, 1080×1920, duration) and a full decode.

## Phase 6 (API, MCP, integrations)

- SQLite via better-sqlite3 + Drizzle; migrations are generated by drizzle-kit into `drizzle/` and applied on first use; the database lives in `DATA_DIR/postframe.db`.
- API keys look like `pf_<32 chars>`; only a SHA-256 hash is stored (keys are high-entropy, so a slow hash isn't needed). The plain key is shown once.
- Keys are created with `npm run api-key` on the server, or from Settings only when `ADMIN_TOKEN` is set (compared in constant time), so an exposed UI can't mint keys.
- `API_ALLOW_LOCAL_NO_AUTH` trusts only a localhost Host header without `X-Forwarded-For`; it is off by default and documented as safe only when listening on 127.0.0.1.
- Rate limiting is a fixed one-minute window per key, in memory (single instance), with `X-RateLimit-*` and `Retry-After` headers.
- API renders are saved through one storage helper (local `data/outputs/<date>/…` or S3 when `S3_BUCKET` is set) and recorded in History; browser exports record metadata only.
- Presets are edited in the browser and the full list is synced to the server (`PUT /api/presets`), so the API's `?preset=` uses the same names; the browser's default preset becomes the API default.
- The OpenAPI document is hand-written in `lib/api/openapi.ts` and the `/docs` page renders from it, so they can't drift; no Swagger UI dependency.
- The MCP server is a separate workspace package that only talks to the REST API (no shared code), so it can be published and run anywhere; images come back inline and every file is also saved to an output folder.
- Streamable HTTP MCP runs stateless (new server per request) and binds to 127.0.0.1 by default.
- The browser extension only opens `<PostFrame>/?url=<post link>`; it reads no page content beyond the post link and sends nothing elsewhere.

## Phase 7 (responsive, PWA, static demo, deploy)

- ffmpeg is installed in the app image (Debian `ffmpeg`, `FFMPEG_PATH=/usr/bin/ffmpeg`) rather than run as a separate compose service: the app runs ffmpeg as a local process, and a sidecar would need a job protocol for no benefit.
- The Docker image uses Next's standalone output; the API-key CLI is bundled to `scripts/api-key.cjs` with esbuild because the runtime image has no TypeScript tooling.
- `outputFileTracingExcludes` keeps `data/`, `out/` and test output out of every build, so a local database or key can never ship in an image.
- `/api/health` reports database and ffmpeg availability for the Docker healthcheck; it exposes no configuration.
- `API_ALLOW_LOCAL_NO_AUTH` accepts an `X-Forwarded-For` made only of loopback addresses, because Next's own production server adds the socket address.
- An explicit `size=WxH` in the API means exact pixels: scale defaults to 1 unless `scale` is passed.
- The service worker is hand-written (no Workbox): network-first pages, cache-first hashed assets, never caches `/api/*` or other origins. On install it precaches the editor page, its assets, the chunks those load lazily (found by scanning the JS), the resvg wasm and the Latin Inter fonts, so the editor and custom posts work offline.
- Cached assets are matched without the query and served as new Responses, because Turbopack's worker reads its config from its own URL and a cached Response would otherwise replace that URL.
- The static demo is the same app built with `output: "export"` and only `.tsx` page files, so route handlers drop out; a banner lists what needs a server.
- Pages deploys through the official `actions/deploy-pages` flow, with the base path taken from `actions/configure-pages`, so it works for project pages and custom domains.
- On Vercel the data folder defaults to `/tmp/postframe` (the only writable path); documented as non-durable.
- Responsive checks run every page in both Playwright projects (390 px and 1440 px) and fail on any horizontal overflow.
- The README links point to `pyroplast/postframe`, the repository's home on GitHub.
- `npm run typecheck` runs `next typegen` first because the global route types live in git-ignored `.next/`; the static build skips its own type check since it drops route.ts files.
