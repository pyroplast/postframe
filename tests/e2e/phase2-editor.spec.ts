import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

// Phase 2 path: build a custom post (no network), export PNG in the browser,
// render the same post+style on the server, and compare pixels.
test("browser export matches server render", async ({ page, request }, info) => {
  await page.goto("/");
  await expect(page.getByTestId("preview-img")).toBeVisible();
  await page.getByTestId("custom-button").click();
  const form = page.getByTestId("custom-form");
  await form.locator('input[name="name"]').fill("Visual Test");
  await form.locator('input[name="handle"]').fill("visual_test");
  await form.locator('textarea[name="text"]').fill(
    "Pixel check with @mentions, #hashtags and links https://example.com/path 🎉👍🏽\nمرحبا بالعالم\n你好，世界。こんにちは\n" +
      "A longer sentence that wraps across several lines so line breaking has to agree between the browser and the server.",
  );
  await page.getByTestId("custom-submit").click();
  await expect(page.getByTestId("custom-badge")).toBeVisible();
  await page.getByRole("radio", { name: "×1" }).click();
  await page.waitForTimeout(800);

  const state = await page.evaluate(() => window.__postframe!);
  expect(state.post.isCustom).toBe(true);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-button").click()]);
  expect(download.suggestedFilename()).toMatch(/^postframe_visual_test_custom-.+\.png$/);
  const browserPng = PNG.sync.read(readFileSync((await download.path())!));

  const res = await request.post("/api/render", { data: { post: state.post, style: state.style, format: "png" } });
  expect(res.ok()).toBeTruthy();
  const serverPng = PNG.sync.read(Buffer.from(await res.body()));

  expect([browserPng.width, browserPng.height]).toEqual([serverPng.width, serverPng.height]);
  const diff = new PNG({ width: serverPng.width, height: serverPng.height });
  const changed = pixelmatch(browserPng.data, serverPng.data, diff.data, serverPng.width, serverPng.height, { threshold: 0.1 });
  const ratio = changed / (serverPng.width * serverPng.height);
  await info.attach("diff.png", { body: PNG.sync.write(diff), contentType: "image/png" });
  console.log(`pixel diff ratio ${ratio.toFixed(5)} (${changed}px of ${serverPng.width}x${serverPng.height})`);
  expect(ratio).toBeLessThan(0.005); // < 0.5 % of pixels may differ (anti-aliasing)
});

test("settings change the preview and sizes apply", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByTestId("preview-img")).toBeVisible();
  if (info.project.name === "mobile") {
    await page.getByTestId("mobile-style-button").click();
  }
  const panel = page.getByTestId("settings-panel").last();
  await panel.getByTestId("size-select").selectOption("ig-portrait");
  await expect(page.getByTestId("preview-img")).toHaveAttribute("data-height", "1350");
  await expect(page.getByTestId("preview-img")).toHaveAttribute("data-width", "1080");
  await panel.getByTestId("layout-select").selectOption("quote");
  await expect.poll(async () => page.evaluate(() => window.__postframe?.style.layout)).toBe("quote");
});
