# PostFrame

Open-source, self-hosted tool that turns public X posts into images, carousels, PDFs and short videos. Bring your own model for AI features.

> Work in progress. This README only lists what works today.

## What works

- Fetch a public post by URL (x.com, twitter.com, mobile, fxtwitter/vxtwitter) or ID, with automatic fallback: public syndication endpoint → your X API v2 token → oEmbed (text only).
- Gather a thread by walking up the author's self-reply chain.
- `GET /api/post?url=…`, `GET /api/thread?url=…`, `GET /api/media?url=…` (allowlisted X media proxy).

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
