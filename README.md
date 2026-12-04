# PostFrame

Open-source, self-hosted tool that turns public X posts into images, carousels, PDFs and short videos. Bring your own model for AI features.

> Work in progress. This README only lists what works today.

## What works

- Fetch a public post by URL (x.com, twitter.com, mobile, fxtwitter/vxtwitter) or ID, with automatic fallback: public syndication endpoint → your X API v2 token → oEmbed (text only).
- Gather a thread by walking up the author's self-reply chain.
- Manual mode ("Custom post"): type the post yourself; it is labelled as custom in the editor and in exported file metadata.
- Editor at `/`: live preview that is pixel-identical to the export, four layouts (classic, minimal, quote, chat bubble), light/dim/dark/custom themes, per-element toggles ("Hide all metrics" in one click), solid/gradient (10 presets + editor)/image/transparent backgrounds, optional Unsplash search with your own key, padding/radius/width/shadow/font scale/alignment, logo + footer branding (watermark off by default), size presets (Instagram, Story/Reels/TikTok, X, LinkedIn, slide, auto, custom) at ×1/×2/×3.
- Export PNG, JPEG, WebP, SVG, a self-contained HTML snippet, or copy to clipboard. Files are named `postframe_<handle>_<id>.<ext>` and carry a link to the original post in their metadata.
- Presets: save, set a default, import/export JSON.
- Long text, RTL (Arabic, Hebrew), color emoji and CJK render correctly.
- **Thread view** at `/thread`: load a thread from any of its post links (or build one from custom posts), reorder, remove, add missing posts by URL, and export as one tall image, a ZIP of separate images, a numbered carousel ("2 of 7", same branding on every slide, optional cover and end card) as a ZIP, or a PDF. With a model connected: plan slides with AI, write a cover hook and summary, translate the whole thread.
- **Bulk mode** at `/bulk`: up to 50 links, one preset, rendered three at a time with progress; failures are listed with the reason, can be retried, and are written to `FAILED.txt` in the ZIP.
- **Video** at `/video`: a post becomes a 5–30 s MP4 (1080×1920 or 1080×1080) with fade, slide-up or typewriter animation over a slow-zoom, drifting or still background, plus optional music you upload. If the post has a video, it is placed under the card and keeps its sound. Subtitles: generate them from the video's audio with your connector (OpenAI/Groq Whisper, Gemini, or a local Whisper server), optionally translate them, or upload an `.srt`/`.vtt`; they are drawn into the video. A thread becomes a slideshow with crossfades. Self-hosted renders with native ffmpeg (`ffmpeg-static`, or `FFMPEG_PATH`); the static demo uses ffmpeg.wasm in the browser.
- **Bring your own model** (Settings → Models): connectors for Anthropic (Claude), OpenAI, Google Gemini, OpenRouter, Mistral, Groq and any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM, LiteLLM, Azure OpenAI). Add, edit, delete, fetch the model list, and test (shows latency, the reply and token cost). Pick a default connector and, optionally, one per task.
- AI tasks in the editor: translate (mentions, hashtags and links are protected; optional "Translated from …" label), three captions for Instagram/TikTok/LinkedIn with tone and hashtags, alt text (uses the exported image when the model supports vision; embedded in file metadata), and a style suggestion (validated JSON, retried when invalid). Carousel planning and hook/summary are available to the thread and video tools. Each run shows tokens, time and estimated cost (prices live in `lib/ai/prices.ts`).
- Without a connector, AI buttons say "Connect a model in Settings". Nothing in PostFrame calls a hosted model on its own.
- Internal endpoints: `GET /api/post?url=…`, `GET /api/thread?url=…`, `GET /api/media?url=…` (allowlisted X media proxy), `POST /api/render`.

## Your keys

- **Browser only (default).** Keys are encrypted in your browser with a passphrase (AES-GCM, key derived with PBKDF2-SHA256) and decrypted only in memory. Anthropic, OpenAI, Gemini, OpenRouter and local endpoints are called straight from the browser. Mistral and Groq block browser calls, so their requests go through `/api/ai`, a stateless relay that uses the key for that one request and never stores or logs it.
- **Server (single-user self-hosting).** Put keys in `.env` (see `.env.example`). They show up as read-only "server" connectors, are used by the API/MCP, and never reach the browser.

Local models: start Ollama with `OLLAMA_ORIGINS=*` (or your PostFrame origin) so the browser may call it, then add a connector with base URL `http://localhost:11434/v1`.

## Quick start

```bash
npm install
npm run dev
```

## Tests

```bash
npm test          # unit tests, offline (recorded fixtures)
npm run test:e2e  # Playwright (uses a stub OpenAI-compatible server for AI tasks)
```

Live provider tests run only when the key is in your environment, e.g. `ANTHROPIC_API_KEY=… npm test -- ai.live`.
