import { beforeEach, describe, expect, it } from "vitest";
import { fetchPost, fetchThread, parsePostRef, parseManyRefs, buildCustomPost } from "@/lib/sources";
import { clearSyndicationCache, syndicationToken } from "@/lib/sources/syndication";
import { oembedSource } from "@/lib/sources/oembed";
import { fixtureFetch } from "../helpers/fixture-fetch";
import type { FetchFn } from "@/lib/sources/types";

const ctx = (extra: { xBearerToken?: string; fetch?: FetchFn } = {}) => ({ fetch: fixtureFetch(), ...extra });

beforeEach(() => clearSyndicationCache());

describe("input parsing", () => {
  it.each([
    ["https://x.com/jack/status/20", "20", "jack"],
    ["https://twitter.com/jack/status/20?s=20&t=abc", "20", "jack"],
    ["https://mobile.twitter.com/jack/status/20/photo/1", "20", "jack"],
    ["https://x.com/i/status/20", "20", undefined],
    ["https://x.com/i/web/status/20", "20", undefined],
    ["https://fxtwitter.com/jack/status/20", "20", "jack"],
    ["https://vxtwitter.com/jack/status/20", "20", "jack"],
    ["x.com/jack/status/20", "20", "jack"],
    ["20", "20", undefined],
  ])("parses %s", (input, id, handle) => {
    const r = parsePostRef(input);
    expect(r?.id).toBe(id);
    expect(r?.handle).toBe(handle);
  });
  it("rejects foreign hosts and junk", () => {
    expect(parsePostRef("https://example.com/jack/status/20")).toBeNull();
    expect(parsePostRef("hello")).toBeNull();
    expect(parsePostRef("https://x.com/jack")).toBeNull();
  });
  it("parses a pasted list and dedupes", () => {
    const { refs, invalid } = parseManyRefs("https://x.com/a/status/1\nhttps://x.com/b/status/2, 1 nope");
    expect(refs.map((r) => r.id)).toEqual(["1", "2"]);
    expect(invalid).toEqual(["nope"]);
  });
  it("derives the syndication token like react-tweet", () => {
    expect(syndicationToken("20")).toMatch(/^[0-9a-z]+$/);
  });
});

describe("syndication source (recorded fixtures)", () => {
  it("text post", async () => {
    const { post } = await fetchPost("https://x.com/jack/status/20", ctx());
    expect(post.text).toBe("just setting up my twttr");
    expect(post.author.handle).toBe("jack");
    expect(post.author.verified).toBe("blue");
    expect(post.metrics.likes).toBeGreaterThan(0);
    expect(post.source).toBe("syndication");
    expect(post.isCustom).toBe(false);
    expect(post.author.avatarUrl).toContain("_400x400");
  });

  it("post with 4 images strips the media link and keeps entities", async () => {
    const { post } = await fetchPost("1900000000000000010", ctx());
    expect(post.media).toHaveLength(4);
    expect(post.media.every((m) => m.type === "photo")).toBe(true);
    expect(post.media[0].alt).toBe("Fixture photo 1");
    expect(post.text).not.toContain("t.co");
    expect(post.entities.map((e) => e.type)).toEqual(["hashtag", "mention"]);
    const cps = Array.from(post.text);
    for (const e of post.entities) expect(cps.slice(e.start, e.end).join("")).toBe(e.text);
  });

  it("video post picks the best mp4 and poster", async () => {
    const { post } = await fetchPost("1585341984679469056", ctx());
    expect(post.media).toHaveLength(1);
    expect(post.media[0].type).toBe("video");
    expect(post.media[0].videoUrl).toMatch(/\.mp4/);
    expect(post.media[0].url).toMatch(/pbs\.twimg\.com/);
    expect(post.media[0].durationMs).toBe(9301);
    expect(post.text).not.toMatch(/t\.co/);
  });

  it("quote post includes the quoted post and decodes HTML", async () => {
    const { post } = await fetchPost("1900000000000000020", ctx());
    expect(post.text).toContain("Still undefeated & still short.");
    expect(post.entities[0]).toMatchObject({ type: "cashtag", text: "$TWTR" });
    expect(post.quoted?.id).toBe("20");
    expect(post.quoted?.text).toBe("just setting up my twttr");
  });

  it("link card", async () => {
    const { post } = await fetchPost("1683920951807971329", ctx());
    expect(post.card?.title).toBe("Introducing React Tweet");
    expect(post.card?.size).toBe("large");
    expect(post.card?.imageUrl).toMatch(/card_img/);
  });

  it("long post is flagged as truncated without a token", async () => {
    const { post, warnings } = await fetchPost("1969515038512926823", ctx());
    expect(post.truncated).toBe(true);
    expect(warnings.join(" ")).toMatch(/long post/);
  });

  it("long post is upgraded through the X API with a token", async () => {
    const { post } = await fetchPost("1969515038512926823", ctx({ xBearerToken: "test-token" }));
    expect(post.source).toBe("x-api");
    expect(post.truncated).toBeFalsy();
    expect(post.text.length).toBeGreaterThan(280);
    expect(post.metrics.views).toBe(250000);
    const mention = post.entities.find((e) => e.type === "mention");
    expect(Array.from(post.text).slice(mention!.start, mention!.end).join("")).toBe("@tursodatabase");
    expect(post.entities.find((e) => e.type === "url")?.text).toBe("turso.tech/blog");
  });

  it("caches responses", async () => {
    const log: string[] = [];
    const c = { fetch: fixtureFetch({ log }) };
    await fetchPost("20", c);
    await fetchPost("20", c);
    expect(log).toHaveLength(1);
  });

  it("falls back to oEmbed when syndication fails", async () => {
    const failing: FetchFn = async (u, i) => (u.includes("syndication") ? new Response("err", { status: 500 }) : fixtureFetch()(u, i));
    const { post, warnings } = await fetchPost("20", { fetch: failing });
    expect(post.source).toBe("oembed");
    expect(post.text).toBe("just setting up my twttr & friends #hello");
    expect(post.entities[0]).toMatchObject({ type: "hashtag", text: "#hello" });
    expect(post.createdAt.startsWith("2006-03-21")).toBe(true);
    expect(warnings.some((w) => w.includes("syndication"))).toBe(true);
  });

  it("errors helpfully when everything fails", async () => {
    await expect(fetchPost("123", ctx())).rejects.toThrow(/manually/);
  });

  it("oEmbed parser handles author", async () => {
    const p = await oembedSource.getPost("20", ctx());
    expect(p.author.handle).toBe("jack");
  });
});

describe("threads", () => {
  it("follows the reply chain up to the root (5 posts)", async () => {
    const t = await fetchThread("https://x.com/pf_fixtures/status/1900000000000000105", ctx());
    expect(t.posts.map((p) => p.id)).toEqual([
      "1900000000000000101",
      "1900000000000000102",
      "1900000000000000103",
      "1900000000000000104",
      "1900000000000000105",
    ]);
    expect(t.posts.every((p) => p.conversationId === "1900000000000000101")).toBe(true);
    expect(t.complete).toBe(false);
    expect(t.note).toMatch(/last post/);
  });
  it("from a middle post returns the posts up to it", async () => {
    const t = await fetchThread("1900000000000000103", ctx());
    expect(t.posts).toHaveLength(3);
  });
});

describe("manual mode", () => {
  it("builds a custom post with detected entities", () => {
    const p = buildCustomPost({ name: "Ada", handle: "@ada", text: "Hi @bob, see https://example.com/x. #math $AAPL" });
    expect(p.isCustom).toBe(true);
    expect(p.source).toBe("manual");
    expect(p.author.handle).toBe("ada");
    expect(p.entities.map((e) => e.type)).toEqual(["mention", "url", "hashtag", "cashtag"]);
    for (const e of p.entities) expect(Array.from(p.text).slice(e.start, e.end).join("")).toBe(e.text);
  });
});
