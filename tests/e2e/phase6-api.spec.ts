import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { PNG } from "pngjs";

// Phase 6 path: create an API key with the CLI (same ./data as the dev server), render a custom
// post through POST /api/v1/render, check auth, OpenAPI, /docs and that /history lists the render.

test.describe.configure({ mode: "serial" });
let key = "";

test.beforeAll(() => {
  const out = execFileSync("npm", ["run", "-s", "api-key", "--", "create", "e2e"], { encoding: "utf8" });
  key = /pf_[A-Za-z0-9_-]+/.exec(out)?.[0] ?? "";
  expect(key).toMatch(/^pf_/);
});

test("REST API renders a custom post and records it in history", async ({ request, page }, info) => {
  test.skip(info.project.name !== "desktop", "API path runs once");
  const unauth = await request.post("/api/v1/render", { data: {} });
  expect(unauth.status()).toBe(401);

  const text = `API e2e ${Date.now()}`;
  const r = await request.post("/api/v1/render", {
    headers: { authorization: `Bearer ${key}` },
    data: { custom: { name: "Api Tester", handle: "api_tester", text }, size: "1080x1350", theme: "dark" },
  });
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("image/png");
  expect(r.headers()["x-postframe-custom-post"]).toBeTruthy();
  expect(r.headers()["x-ratelimit-limit"]).toBeTruthy();
  const png = PNG.sync.read(await r.body());
  expect([png.width, png.height]).toEqual([1080, 1350]);

  const spec = await (await request.get("/api/v1/openapi.json")).json();
  expect(spec.openapi).toMatch(/^3\./);
  expect(Object.keys(spec.paths)).toContain("/api/v1/render/{postId}");

  await page.goto("/docs");
  await expect(page.getByRole("heading", { name: /API/ }).first()).toBeVisible();
  await expect(page.getByText("render_post").first()).toBeVisible();

  await page.goto("/history");
  await expect(page.getByTestId("history-list")).toContainText("api_tester");
});

test("history and docs pages render on mobile", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "mobile layout check");
  await page.goto("/docs");
  await expect(page.getByText("render_post").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.goto("/history");
  await expect(page.locator("main")).toBeVisible();
});
