import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";

// Isolated database and outputs for this file.
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "pf-api-"));
process.env.API_RATE_LIMIT_PER_MINUTE = "3";

const { createApiKey, listApiKeys, revokeApiKey, verifyApiKey } = await import("@/lib/server/api-keys");
const { authenticate } = await import("@/lib/server/api");
const { rateLimit, resetRateLimits } = await import("@/lib/server/rate-limit");
const { apiStyle, replacePresets, listServerPresets } = await import("@/lib/server/presets");
const { listHistory } = await import("@/lib/server/history");
const { readOutput } = await import("@/lib/server/storage");
const { openApiSpec } = await import("@/lib/api/openapi");
const { DEFAULT_STYLE } = await import("@/lib/render/options");
const renderRoute = await import("@/app/api/v1/render/route");
const { readPngText } = await import("@/lib/render/metadata");

const req = (key: string | null, body?: unknown, headers: Record<string, string> = {}) =>
  new Request("http://example.com/api/v1/render", {
    method: "POST",
    headers: { "content-type": "application/json", host: "example.com", ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });

describe("API keys", () => {
  it("stores only a hash and verifies/revokes keys", () => {
    const k = createApiKey("test");
    expect(k.key).toMatch(/^pf_[A-Za-z0-9_-]{32}$/);
    expect(verifyApiKey(k.key)?.id).toBe(k.id);
    expect(verifyApiKey(k.key + "x")).toBeNull();
    const listed = listApiKeys().find((x) => x.id === k.id)!;
    expect(JSON.stringify(listed)).not.toContain(k.key);
    expect(revokeApiKey(k.id)).toBe(true);
    expect(verifyApiKey(k.key)).toBeNull();
  });
});

describe("auth and rate limit", () => {
  beforeAll(() => resetRateLimits());

  it("requires a key, and allows local calls only when enabled", () => {
    expect(authenticate(req(null)).ok).toBe(false);
    process.env.API_ALLOW_LOCAL_NO_AUTH = "1";
    expect(authenticate(req(null)).ok).toBe(false); // host is example.com
    expect(authenticate(req(null, undefined, { host: "localhost:3000" })).ok).toBe(true);
    expect(authenticate(req(null, undefined, { host: "localhost:3000", "x-forwarded-for": "1.2.3.4" })).ok).toBe(false);
    expect(authenticate(req(null, undefined, { host: "localhost:3000", "x-forwarded-for": "::ffff:127.0.0.1" })).ok).toBe(true); // next start adds this
    expect(authenticate(req(null, undefined, { host: "localhost:3000", "x-forwarded-for": "1.2.3.4, 127.0.0.1" })).ok).toBe(false);
    process.env.API_ALLOW_LOCAL_NO_AUTH = "0";
  });

  it("limits requests per key per minute", () => {
    const t = 1_000_000_020_000;
    expect([1, 2, 3, 4].map(() => rateLimit("k1", 3, t).ok)).toEqual([true, true, true, false]);
    expect(rateLimit("k2", 3, t).ok).toBe(true);
    expect(rateLimit("k1", 3, t + 60_000).ok).toBe(true);
  });

  it("returns 429 with headers when over the limit", async () => {
    resetRateLimits();
    const k = createApiKey("limited").key;
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push(authenticate(req(k)).ok ? 200 : (authenticate(req(k)) as { ok: false; response: Response }).response.status);
    expect(statuses.slice(0, 2)).toEqual([200, 200]);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("presets and style resolution", () => {
  it("syncs presets and resolves preset + overrides + size", () => {
    expect(replacePresets([{ name: "Brand", style: { ...DEFAULT_STYLE, theme: "dark" } }, { name: "Bad", style: { theme: 42 } }], "Brand")).toBe(1);
    expect(listServerPresets().map((p) => [p.name, p.isDefault])).toEqual([["Brand", true]]);
    const s = apiStyle({ preset: "Brand", style: { radius: 4 }, size: "1080x1350", scale: 1 });
    expect(s).toMatchObject({ theme: "dark", radius: 4, size: { preset: "custom", width: 1080, height: 1350 }, scale: 1 });
    expect(apiStyle({}).theme).toBe("dark"); // default preset
    expect(() => apiStyle({ preset: "missing" })).toThrow(/Unknown preset/);
    expect(() => apiStyle({ size: "huge" })).toThrow(/size must look like/);
    expect(apiStyle({ size: "1080x1350" }).scale).toBe(1); // explicit size = exact pixels
    expect(apiStyle({ size: "1080x1350", scale: 2 }).scale).toBe(2);
  });
});

describe("POST /api/v1/render", () => {
  it("renders a custom post, labels it, and stores the output in history", async () => {
    resetRateLimits();
    const k = createApiKey("render").key;
    const res = await renderRoute.POST(req(k, { custom: { name: "API Test", handle: "api_test", text: "Rendered through the REST API" }, size: "800x0", scale: 1 }), undefined as never);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-postframe-custom-post")).toBe("1");
    expect(res.headers.get("x-ratelimit-limit")).toBe("3");
    const png = new Uint8Array(await res.arrayBuffer());
    expect(PNG.sync.read(Buffer.from(png)).width).toBe(800);
    expect(readPngText(png).Comment).toMatch(/^Custom post/);
    const h = listHistory()[0];
    expect(h).toMatchObject({ source: "api", kind: "image", handle: "api_test", isCustom: true });
    expect((await readOutput(h.storageKey!)).data?.byteLength).toBe(png.byteLength);
  });

  it("rejects invalid bodies with 400", async () => {
    resetRateLimits();
    const k = createApiKey("bad").key;
    const res = await renderRoute.POST(req(k, { format: "gif" }), undefined as never);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/format/);
  });
});

describe("OpenAPI", () => {
  it("describes every v1 endpoint", () => {
    const spec = openApiSpec("http://localhost:3000");
    expect(Object.keys(spec.paths).sort()).toEqual(["/api/v1/ai/{task}", "/api/v1/post/{postId}", "/api/v1/render", "/api/v1/render/{postId}", "/api/v1/thread", "/api/v1/video"]);
    expect(spec.components.securitySchemes.bearer.scheme).toBe("bearer");
  });
});
