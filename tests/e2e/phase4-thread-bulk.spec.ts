import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { PNG } from "pngjs";
import { buildCustomPost } from "../../lib/sources/manual";
import { readPngText } from "../../lib/render/metadata";

// Phase 4 path: build a 3-post thread from custom posts (offline), reorder it,
// export carousel ZIP, PDF and one tall image; then bulk-render with a stubbed
// /api/post (two posts + one failure) and check the ZIP.

async function addCustom(page: Page, text: string) {
  await page.getByTestId("thread-add-custom").click();
  const form = page.getByTestId("custom-form");
  await form.locator('input[name="name"]').fill("Thread Tester");
  await form.locator('input[name="handle"]').fill("thread_tester");
  await form.locator('textarea[name="text"]').fill(text);
  await page.getByTestId("custom-submit").click();
  await expect(form).toBeHidden();
}

async function download(page: Page, testId: string) {
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  return { name: d.suggestedFilename(), bytes: readFileSync((await d.path())!) };
}

test("thread: reorder and export carousel, PDF and tall image", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/thread");
  for (const t of ["First post of the thread 🧵", "Second post with a #hashtag", "Third and final post. Thanks for reading!"]) await addCustom(page, t);
  await expect(page.getByTestId("thread-post")).toHaveCount(3);

  // Move the third post up one place, then back.
  await page.getByTestId("thread-post").nth(2).getByRole("button", { name: "Move up" }).click();
  let texts = await page.evaluate(() => window.__postframeThread!.posts.map((p) => p.text));
  expect(texts[1]).toMatch(/^Third/);
  await page.getByTestId("thread-post").nth(1).getByRole("button", { name: "Move down" }).click();
  texts = await page.evaluate(() => window.__postframeThread!.posts.map((p) => p.text));
  expect(texts.map((t) => t.split(" ")[0])).toEqual(["First", "Second", "Third"]);

  // Carousel with a cover: 4 slides, all numbered.
  await page.getByTestId("thread-title").fill("Three posts, one carousel");
  await expect(page.getByTestId("slide-preview")).toHaveCount(4);
  const carousel = await download(page, "thread-export");
  expect(carousel.name).toMatch(/^postframe_thread_tester_custom-.+_carousel\.zip$/);
  const zip = await JSZip.loadAsync(carousel.bytes);
  expect(Object.keys(zip.files).sort()).toEqual(["SOURCE.txt", "slide-01.png", "slide-02.png", "slide-03.png", "slide-04.png"]);
  const slide = PNG.sync.read(Buffer.from(await zip.file("slide-02.png")!.async("uint8array")));
  expect(slide.width / slide.height).toBeCloseTo(1080 / 1350, 2);
  expect(await zip.file("SOURCE.txt")!.async("string")).toContain("custom posts");

  // PDF: one page per slide.
  await page.getByRole("radio", { name: "PDF" }).click();
  const pdfFile = await download(page, "thread-export");
  const pdf = await PDFDocument.load(pdfFile.bytes);
  expect(pdf.getPageCount()).toBe(4);
  expect(pdf.getTitle()).toMatch(/^Thread by Thread Tester/);

  // One tall image.
  await page.getByRole("radio", { name: "Tall image" }).click();
  const tall = await download(page, "thread-export");
  const png = PNG.sync.read(tall.bytes);
  expect(png.height).toBeGreaterThan(1000);
  expect(readPngText(new Uint8Array(tall.bytes)).Title).toMatch(/^Thread by Thread Tester/);
});

test("bulk: renders many posts, reports failures, zips results", async ({ page }) => {
  const posts = ["111", "222"].map((n) => ({ ...buildCustomPost({ name: `Bulk ${n}`, handle: `bulk_${n}`, text: `Bulk post ${n}` }), isCustom: false, id: `9${n}`, url: `https://x.com/bulk_${n}/status/9${n}` }));
  await page.route("**/api/post?**", async (route) => {
    const u = new URL(route.request().url()).searchParams.get("url") ?? "";
    const p = posts.find((x) => u.includes(x.id));
    if (p) return route.fulfill({ json: { post: p, warnings: [] } });
    return route.fulfill({ status: 404, json: { error: "This post was deleted or is private." } });
  });
  await page.goto("/bulk");
  await page.getByTestId("bulk-input").fill("https://x.com/bulk_111/status/9111\nhttps://x.com/bulk_222/status/9222, 9333\nnope");
  await expect(page.getByTestId("bulk-count")).toContainText("3 posts · 1 not recognised: nope");
  await page.getByTestId("bulk-start").click();
  await expect(page.getByTestId("bulk-progress")).toHaveText("3 of 3 · 2 done · 1 failed");
  await expect(page.getByTestId("bulk-rows")).toContainText("This post was deleted or is private.");
  const z = await download(page, "bulk-download");
  const zip = await JSZip.loadAsync(z.bytes);
  expect(Object.keys(zip.files).sort()).toEqual(["FAILED.txt", "SOURCES.txt", "postframe_bulk_111_9111.png", "postframe_bulk_222_9222.png"]);
  expect(await zip.file("FAILED.txt")!.async("string")).toContain("9333");
});
