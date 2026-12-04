import { test, expect } from "@playwright/test";

// Phase 1 path: the post API fetches a public post and the media proxy serves its avatar.
// Hits the live syndication endpoint (end-to-end); unit tests cover fixtures offline.
test("fetches a public post and proxies its avatar", async ({ request }) => {
  const res = await request.get("/api/post?url=https://x.com/jack/status/20");
  expect(res.ok()).toBeTruthy();
  const { post } = await res.json();
  expect(post.text).toBe("just setting up my twttr");
  const media = await request.get(`/api/media?url=${encodeURIComponent(post.author.avatarUrl)}`);
  expect(media.ok()).toBeTruthy();
  expect(media.headers()["content-type"]).toContain("image");
  const blocked = await request.get("/api/media?url=https://example.com/a.png");
  expect(blocked.status()).toBe(400);
});
