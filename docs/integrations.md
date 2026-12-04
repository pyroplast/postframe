# Automations: n8n, Make, Zapier

PostFrame's REST API (`/api/v1`) works with any tool that can send an HTTP request. You need a self-hosted PostFrame reachable from the automation tool, and an API key:

```bash
npm run api-key -- create "automations"
```

Send it as a header: `Authorization: Bearer pf_…`. Full reference: `/docs` in your PostFrame, or `/api/v1/openapi.json`.

Respect the source: rendered files link to the original post in their metadata. Keep the credit when you repost, and follow X's terms and the author's wishes.

## n8n

1. Import `examples/n8n-postframe-workflow.json` (Workflows → Import from file).
2. Create a credential of type **Header Auth** named `PostFrame API key`: name `Authorization`, value `Bearer pf_…`.
3. Set `POSTFRAME_URL` in n8n's environment (or edit the URLs in the HTTP nodes).
4. Activate, then `POST {"url": "https://x.com/…/status/…"}` to the webhook. The workflow renders a 1080×1350 PNG and writes three Instagram captions with your server model (set e.g. `ANTHROPIC_API_KEY` in PostFrame's `.env`).

Add any node after **Render image** to send the binary `image` property to Drive, Telegram, Slack or a social scheduler.

## Make (Integromat)

1. Add an **HTTP → Make a request** module.
2. URL `https://your-postframe/api/v1/render`, method `POST`, header `Authorization: Bearer pf_…`, body type `Raw` / `JSON`:
   ```json
   { "url": "{{1.url}}", "preset": "Brand", "size": "1080x1350", "format": "png" }
   ```
3. Turn on **Parse response** off and use the response data as a file in the next module (e.g. Google Drive → Upload a file, or Instagram for Business → Create a photo post via a hosted URL).

For video, call `/api/v1/video` with `{ "url": "…", "options": { "duration": 8, "animation": "typewriter" } }`; rendering takes a few seconds, so raise the module timeout to 300 s.

## Zapier

1. Add **Webhooks by Zapier → Custom Request**.
2. Method `POST`, URL `https://your-postframe/api/v1/render`, Data `{"url": "{{post_url}}", "size": "1080x1350"}`, Headers: `Authorization` = `Bearer pf_…`, `Content-Type` = `application/json`.
3. Zapier stores binary responses as a file you can pass to later steps. For captions, call `/api/v1/ai/caption` and map `output.variants`.

## Rate limits and storage

- Each key may make `API_RATE_LIMIT_PER_MINUTE` requests per minute (default 60). Responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`; over the limit you get HTTP 429 with `Retry-After`.
- Every API render is saved to `data/outputs` (or your S3 bucket) and listed in **History**. Set `SAVE_API_OUTPUTS=0` to turn that off.
