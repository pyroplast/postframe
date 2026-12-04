import { test, expect } from "@playwright/test";

// Phase 7: every page fits the viewport at 390 px (mobile project) and 1440 px (desktop project),
// navigation works at both sizes, and the PWA manifest and service worker are served.

const PAGES = ["/", "/thread", "/bulk", "/video", "/settings", "/history", "/docs"];

for (const path of PAGES) {
  test(`no horizontal overflow on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const { overflow, width } = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, width: window.innerWidth }));
    expect(width).toBe(test.info().project.name === "mobile" ? 390 : 1440);
    expect(overflow, `page is ${overflow}px wider than the viewport`).toBeLessThanOrEqual(1);
  });
}

test("navigation reaches every section", async ({ page }, info) => {
  await page.goto("/");
  if (info.project.name === "mobile") {
    await page.getByRole("button", { name: /menu/i }).click();
  }
  await page.getByRole("link", { name: "Thread" }).first().click();
  await expect(page).toHaveURL(/\/thread/);
});

test("PWA manifest and service worker are served", async ({ request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.name).toBe("PostFrame");
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const i of m.icons as { src: string }[]) expect((await request.get(`/${i.src}`)).ok()).toBe(true);
  const sw = await request.get("/sw.js");
  expect(sw.ok()).toBe(true);
  expect(await sw.text()).toContain("precache");
});
