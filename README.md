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
- **History** at `/history`: exports from the browser and every API render (files kept in `data/outputs` or S3), stored in SQLite (`data/postframe.db`, Drizzle ORM).
- **REST API** at `/api/v1` with hashed API keys and a per-key rate limit: render a post (GET by ID or POST), a thread (tall PNG, image ZIP, carousel ZIP or PDF), a video, any AI task, or fetch a post as JSON. OpenAPI at `/api/v1/openapi.json`, docs with curl examples at `/docs`. Presets you save in the editor sync to the server and can be used as `?preset=`.
- **MCP server** (`packages/mcp`): tools `render_post`, `render_thread`, `post_to_video`, `translate_post`, `write_caption` over stdio or streamable HTTP; it calls the REST API.
- **Automations**: n8n, Make and Zapier recipes in [`docs/integrations.md`](docs/integrations.md) and an importable n8n workflow in [`examples/`](examples/n8n-postframe-workflow.json).
- **Browser extension** (`extension/`, Manifest V3): a button under each post on x.com and a right-click item that open the post in your PostFrame.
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

## API

```bash
npm run api-key -- create "my-automation"      # prints pf_… once
curl -H "Authorization: Bearer pf_…" "http://localhost:3000/api/v1/render/20?size=1080x1350&theme=dark" -o post.png
curl -H "Authorization: Bearer pf_…" -H "content-type: application/json" \
  -d '{"url":"https://x.com/user/status/123","output":"pdf"}' http://localhost:3000/api/v1/thread -o thread.pdf
curl -H "Authorization: Bearer pf_…" -H "content-type: application/json" \
  -d '{"url":"https://x.com/jack/status/20","options":{"duration":8,"animation":"typewriter"}}' http://localhost:3000/api/v1/video -o post.mp4
```

AI endpoints (`POST /api/v1/ai/{task}`) use a server connector from `.env` (or a `connector` you pass). See `/docs` for every endpoint.

## MCP server

Build it once with `npm run mcp:build`, create an API key, then add it to your client. Replace the path with where you cloned PostFrame.

Claude Code:

```bash
claude mcp add postframe --env POSTFRAME_URL=http://localhost:3000 --env POSTFRAME_API_KEY=pf_… -- node /path/to/postframe/packages/mcp/dist/cli.js
```

Claude Desktop (`claude_desktop_config.json`) and Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "postframe": {
      "command": "node",
      "args": ["/path/to/postframe/packages/mcp/dist/cli.js"],
      "env": { "POSTFRAME_URL": "http://localhost:3000", "POSTFRAME_API_KEY": "pf_…" }
    }
  }
}
```

Streamable HTTP instead of stdio: `POSTFRAME_API_KEY=pf_… node packages/mcp/dist/cli.js --http 3333` serves `http://127.0.0.1:3333/mcp`. Files (videos, ZIPs, PDFs, images) are saved to `POSTFRAME_OUTPUT_DIR` (default `./postframe-output`); images are also returned inline.

## Browser extension

Open `chrome://extensions`, turn on Developer mode, **Load unpacked** → the `extension/` folder. Set your PostFrame address in the extension's popup. Click ▣ under a post (Shift-click for the thread view, Alt-click for video) or right-click a post link → Open in PostFrame.

## Tests

```bash
npm test          # unit tests, offline (recorded fixtures)
npm run test:e2e  # Playwright (uses a stub OpenAI-compatible server for AI tasks)
```

Live provider tests run only when the key is in your environment, e.g. `ANTHROPIC_API_KEY=… npm test -- ai.live`.
