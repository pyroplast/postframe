import { test, expect, type Page } from "@playwright/test";
import { startStubOpenAI, type StubServer } from "../helpers/stub-openai";

// Phase 3 path: create the key vault, add a local OpenAI-compatible connector
// (a stub standing in for Ollama), test it, then translate, caption, alt text
// and style suggestion from the editor. The browser calls the stub directly.
let stub: StubServer;
async function openPanel(page: Page) {
  const mobile = page.getByTestId("mobile-style-button");
  if (await mobile.isVisible()) await mobile.click();
}
test.beforeAll(async () => {
  stub = await startStubOpenAI();
});
test.afterAll(async () => {
  await stub.close();
});

test("connect a local model and run AI tasks", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /Base UI|hydrat|Warning:/i.test(m.text())) consoleErrors.push(m.text());
  });
  await page.goto("/");
  await expect(page.getByTestId("preview-img")).toBeVisible();
  await openPanel(page);
  await expect(page.getByTestId("ai-connect").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect a model in Settings" }).filter({ visible: true })).toBeVisible();

  await page.goto("/settings");
  await page.getByPlaceholder("Passphrase", { exact: true }).fill("correct horse battery");
  await page.getByPlaceholder("Repeat passphrase").fill("correct horse battery");
  await page.getByTestId("vault-submit").click();
  await page.getByTestId("add-connector").click();
  const form = page.getByTestId("connector-form");
  await form.getByRole("button", { name: "Ollama (local)" }).click();
  await form.locator('input[name="connector-name"]').fill("Stub local");
  await form.locator('input[name="connector-baseurl"]').fill(stub.url);
  await form.getByRole("button", { name: "Fetch models" }).click();
  await expect(form.getByText("2 models found")).toBeVisible();
  await form.locator('input[name="connector-model"]').fill("stub-small");
  await form.getByTestId("connector-test").click();
  await expect(form.getByTestId("connector-test-result")).toContainText("PostFrame connected.");
  await expect(form.getByTestId("connector-test-result")).toContainText("42 in / 17 out tokens");
  await form.getByTestId("connector-save").click();
  await expect(page.getByTestId("connector-row").filter({ hasText: "Stub local" })).toBeVisible();

  // Key material never lands in localStorage in plain text.
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  expect(stored).toContain("pf:vault");
  expect(stored).not.toContain(stub.url.replace("/v1", "") + "\",\"apiKey");

  // Back to the editor: the vault stays unlocked within this page session only
  // after a reload, so unlock again when asked.
  await page.goto("/");
  await expect(page.getByTestId("preview-img")).toBeVisible();
  await openPanel(page);
  const translateBtn = page.getByTestId("ai-translate").filter({ visible: true });
  await page.getByLabel("Target language").filter({ visible: true }).fill("Spanish");
  await translateBtn.click();
  await page.getByPlaceholder("Passphrase", { exact: true }).fill("correct horse battery");
  await page.getByTestId("vault-submit").click();
  await expect.poll(async () => page.evaluate(() => window.__postframe?.post.text ?? "")).toMatch(/^\[Spanish\] /);
  const post = await page.evaluate(() => window.__postframe!.post);
  expect(post.translatedFrom).toBe("English");
  for (const e of post.entities) expect(Array.from(post.text).slice(e.start, e.end).join("")).toBe(e.text);
  await expect(page.getByTestId("ai-usage").filter({ visible: true })).toContainText("Stub local");

  await page.getByTestId("ai-caption").filter({ visible: true }).click();
  await expect(page.getByTestId("ai-captions").filter({ visible: true })).toContainText("Stub caption 3");
  await page.getByTestId("ai-alt").filter({ visible: true }).click();
  await expect(page.getByTestId("ai-alt-text").filter({ visible: true })).toHaveValue(/stub model/);
  await page.getByTestId("ai-style").filter({ visible: true }).click();
  await expect.poll(async () => page.evaluate(() => window.__postframe?.style.theme)).toBe("dark");

  expect(stub.requests.filter((r) => r.path.endsWith("/chat/completions")).length).toBeGreaterThanOrEqual(5);
  expect(consoleErrors).toEqual([]);
});
