import { describe, expect, it, beforeAll } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { fetchPost, buildCustomPost } from "@/lib/sources";
import { clearSyndicationCache } from "@/lib/sources/syndication";
import { renderSvg } from "@/lib/render/render-svg";
import { rasterize } from "@/lib/render/server";
import { mergeStyle, DEFAULT_STYLE, type StyleOptions } from "@/lib/render/options";
import { addPngMetadata, exportMeta, readPngText, exportFilename } from "@/lib/render/metadata";
import type { Post } from "@/lib/post/types";
import { fixtureFetch } from "../helpers/fixture-fetch";
import { offlineEnv } from "../helpers/render-env";

const OUT = join(process.cwd(), "scratch", "render-out");
const env = offlineEnv();
const get = async (id: string) => (await fetchPost(id, { fetch: fixtureFetch() })).post;

async function png(post: Post, style: StyleOptions, name: string) {
  const svg = await renderSvg(post, style, env);
  const bytes = rasterize(svg, style.scale);
  writeFileSync(join(OUT, `${name}.png`), bytes);
  return { svg, img: PNG.sync.read(Buffer.from(bytes)) };
}

beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
  clearSyndicationCache();
});

describe("renderer", () => {
  it("renders a classic text card at auto size", async () => {
    const { svg, img } = await png(await get("20"), mergeStyle(DEFAULT_STYLE, { scale: 1 }), "classic-text");
    expect(svg.width).toBe(620 + 64 * 2);
    expect(img.width).toBe(svg.width);
    expect(svg.height).toBeGreaterThan(200);
  });

  it("renders 4 images, video, quote and link card", async () => {
    for (const id of ["1900000000000000010", "1585341984679469056", "1900000000000000020", "1683920951807971329"]) {
      const { img } = await png(await get(id), mergeStyle(DEFAULT_STYLE, { scale: 1 }), `post-${id}`);
      expect(img.height).toBeGreaterThan(300);
    }
  });

  it("fits a long post into a fixed size", async () => {
    const long = buildCustomPost({ name: "Long Writer", handle: "long", text: Array(40).fill("This sentence repeats to make a very long post.").join(" ") });
    const style = mergeStyle(DEFAULT_STYLE, { size: { preset: "ig-square" }, scale: 1 });
    const { svg, img } = await png(long, style, "long-fit");
    expect([svg.width, svg.height]).toEqual([1080, 1080]);
    expect([img.width, img.height]).toEqual([1080, 1080]);
  });

  it("handles RTL, emoji and CJK", async () => {
    const post = buildCustomPost({
      name: "متعدد اللغات",
      handle: "multi",
      text: "مرحبا بالعالم، هذا نص عربي طويل #تجربة\nשלום עולם\n你好世界，这是一个测试。\nこんにちは世界、テストです。\n안녕하세요 세계\nПривет, мир! 🌄👍🏽❤️👨‍👩‍👧",
    });
    for (const layout of ["classic", "minimal", "quote", "bubble"] as const) {
      const { svg } = await png(post, mergeStyle(DEFAULT_STYLE, { layout, scale: 1, theme: layout === "bubble" ? "dark" : "light" }), `intl-${layout}`);
      expect(svg.svg).toContain("data:image/svg+xml"); // color emoji embedded as images
    }
  });

  it("supports themes, transparent background and scale", async () => {
    const p = await get("1900000000000000020");
    const { img } = await png(p, mergeStyle(DEFAULT_STYLE, { theme: "dim", background: { type: "none" }, scale: 2 }), "dim-transparent");
    expect(img.data[3]).toBe(0); // top-left pixel transparent
    expect(img.width).toBe((620 + 128) * 2);
  });

  it("embeds the source link in PNG metadata and labels custom posts", async () => {
    const p = await get("20");
    const { svg } = await png(p, mergeStyle(DEFAULT_STYLE, { scale: 1 }), "meta");
    const withMeta = addPngMetadata(rasterize(svg, 1), exportMeta(p));
    const text = readPngText(withMeta);
    expect(text.Source).toBe("https://x.com/jack/status/20");
    const custom = buildCustomPost({ name: "A", handle: "a", text: "hi" });
    expect(readPngText(addPngMetadata(rasterize(svg, 1), exportMeta(custom))).Comment).toMatch(/Custom post/);
    expect(PNG.sync.read(Buffer.from(withMeta)).width).toBe(svg.width);
    expect(exportFilename(p, "png")).toBe("postframe_jack_20.png");
  });
});
