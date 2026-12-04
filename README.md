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
- Internal endpoints: `GET /api/post?url=…`, `GET /api/thread?url=…`, `GET /api/media?url=…` (allowlisted X media proxy), `POST /api/render`.

## Quick start

```bash
npm install
npm run dev
```

## Tests

```bash
npm test          # unit tests, offline (recorded fixtures)
npm run test:e2e  # Playwright
```
