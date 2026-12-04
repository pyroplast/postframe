import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { ffprobe, decodeAll } from "../helpers/ffprobe";

// Phase 5 path: custom post → 5 s vertical MP4 with uploaded subtitles, rendered by
// the self-hosted server's ffmpeg, downloaded and checked with ffprobe.
test("renders a post video with subtitles", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "Same server path as desktop; the layout is covered in Phase 7.");
  test.setTimeout(180_000);
  await page.goto("/video");
  await page.getByRole("button", { name: "Custom post" }).click();
  const form = page.getByTestId("custom-form");
  await form.locator('input[name="name"]').fill("Video Tester");
  await form.locator('input[name="handle"]').fill("video_tester");
  await form.locator('textarea[name="text"]').fill("A short post that becomes a short video. 🎬");
  await page.getByTestId("custom-submit").click();
  await page.getByRole("radio", { name: "Typewriter" }).click();
  await page.getByLabel("Length").fill("5");
  await page.getByTestId("srt-input").setInputFiles({ name: "subs.srt", mimeType: "application/x-subrip", buffer: Buffer.from("1\n00:00:00,500 --> 00:00:03,000\nHello from the subtitles\n") });
  await expect(page.getByText("1 cues")).toBeVisible();
  await page.getByTestId("video-render").click();
  await expect(page.getByTestId("video-result")).toBeVisible({ timeout: 150_000 });
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByTestId("video-download").click()]);
  expect(d.suggestedFilename()).toMatch(/^postframe_video_tester_custom-.+\.mp4$/);
  const mp4 = new Uint8Array(readFileSync((await d.path())!));
  const p = ffprobe(mp4);
  expect(p.streams.find((s) => s.codec_type === "video")).toMatchObject({ width: 1080, height: 1920, codec_name: "h264" });
  expect(p.duration).toBeGreaterThan(4.9);
  expect(p.duration).toBeLessThan(5.2);
  decodeAll(mp4);
});
