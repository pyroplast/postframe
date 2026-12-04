import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { PNG } from "pngjs";
import { fetchThread } from "@/lib/sources";
import { carouselStyle, numbered, slidesFromPlan, slidesFromPosts, tallStyle, threadMeta } from "@/lib/thread/compose";
import { buildPdf, buildZip, runQueue } from "@/lib/thread/package";
import { DEFAULT_STYLE } from "@/lib/render/options";
import { renderSvg } from "@/lib/render/render-svg";
import { rasterize } from "@/lib/render/server";
import { fixtureFetch } from "../helpers/fixture-fetch";
import { offlineEnv } from "../helpers/render-env";

const loadThread = () => fetchThread("https://x.com/pf_fixtures/status/1900000000000000105", { fetch: fixtureFetch() });

describe("thread composition", () => {
  it("numbers slides and adds title and end cards", async () => {
    const t = await loadThread();
    const slides = slidesFromPosts(t.posts, { title: { title: "Five things" }, summary: "A short recap." });
    expect(slides).toHaveLength(t.posts.length + 2);
    const n = numbered(slides);
    expect(n[0].extras.titleSlide?.title).toBe("Five things");
    expect(n[1].extras.slide).toEqual({ index: 2, total: slides.length });
    expect(n.at(-1)!.extras.titleSlide?.subtitle).toBe("A short recap.");
    expect(numbered(slidesFromPosts([t.posts[0]]))[0].extras.slide).toBeUndefined();
  });

  it("applies an AI plan, keeping media on the first piece only", async () => {
    const t = await loadThread();
    const [a, b] = t.posts;
    const withMedia = { ...a, media: [{ type: "photo" as const, url: "https://pbs.twimg.com/media/x.jpg", width: 10, height: 10 }] };
    const slides = slidesFromPlan([withMedia, b], {
      slides: [{ items: [{ postId: a.id, text: "First half with #tag" }] }, { items: [{ postId: a.id, text: "second half" }, { postId: b.id, text: b.text }] }],
    });
    expect(slides).toHaveLength(2);
    expect(slides[0].post.media).toHaveLength(1);
    expect(slides[0].post.entities.map((e) => e.text)).toEqual(["#tag"]);
    expect(slides[1].post.media).toHaveLength(0);
    expect(slides[1].extraPosts?.[0].id).toBe(b.id);
  });

  it("forces a fixed size for carousels and auto height for tall images", () => {
    expect(carouselStyle(DEFAULT_STYLE).size).toMatchObject({ width: 1080, height: 1350 });
    const fixed = { ...DEFAULT_STYLE, size: { preset: "slide" as const, width: 1920, height: 1080 } };
    expect(carouselStyle(fixed).size.width).toBe(1920);
    expect(tallStyle(fixed).size.preset).toBe("auto");
  });

  it("renders a tall image containing every post", async () => {
    const t = await loadThread();
    const [first, ...rest] = t.posts;
    const one = await renderSvg(first, tallStyle(DEFAULT_STYLE), offlineEnv());
    const tall = await renderSvg(first, tallStyle(DEFAULT_STYLE), offlineEnv(), { extraPosts: rest });
    expect(tall.height).toBeGreaterThan(one.height * 2);
  });
});

describe("packaging", () => {
  it("builds a PDF with one page per slide and the source link in metadata", async () => {
    const t = await loadThread();
    const style = carouselStyle({ ...DEFAULT_STYLE, scale: 1 });
    const slides = numbered(slidesFromPosts(t.posts.slice(0, 2)));
    const pages = [];
    for (const s of slides) {
      const r = await renderSvg(s.post, style, offlineEnv(), s.extras);
      pages.push({ png: rasterize(r, 1), width: r.width, height: r.height });
    }
    const pdf = await PDFDocument.load(await buildPdf(pages, threadMeta(t.posts)));
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 810, height: 1012.5 });
    expect(pdf.getKeywords()).toContain(t.posts[0].url);
    expect(pdf.getTitle()).toMatch(/^Thread by /);
    const png = PNG.sync.read(Buffer.from(pages[0].png));
    expect([png.width, png.height]).toEqual([1080, 1350]);
  });

  it("zips files with a SOURCE.txt", async () => {
    const t = await loadThread();
    const zip = await JSZip.loadAsync(await buildZip([{ name: "a.png", data: new Uint8Array([1, 2]) }], threadMeta(t.posts)));
    expect(Object.keys(zip.files).sort()).toEqual(["SOURCE.txt", "a.png"]);
    expect(await zip.file("SOURCE.txt")!.async("string")).toContain(t.posts[0].url);
  });

  it("runs a queue with bounded concurrency and keeps failures", async () => {
    let active = 0;
    let peak = 0;
    const progress: number[] = [];
    const res = await runQueue(
      [1, 2, 3, 4, 5, 6],
      2,
      async (n) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        if (n === 4) throw new Error("boom");
        return n * 2;
      },
      (d) => progress.push(d),
    );
    expect(peak).toBe(2);
    expect(progress).toEqual([1, 2, 3, 4, 5, 6]);
    expect(res[3]).toMatchObject({ status: "rejected" });
    expect(res[5]).toEqual({ status: "fulfilled", value: 12 });
  });
});
