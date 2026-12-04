import { describe, expect, it } from "vitest";
import { APICallError } from "ai";
import { generate, testConnector } from "@/lib/ai/generate";
import { protect, restore, suggestionToPatch, extractJson } from "@/lib/ai/tasks";
import { humanizeError } from "@/lib/ai/errors";
import { estimateCost } from "@/lib/ai/prices";
import { callsFromBrowser } from "@/lib/ai/providers";
import { AiError, type ModelConnector } from "@/lib/ai/types";
import { buildCustomPost } from "@/lib/sources";
import { mergeStyle, DEFAULT_STYLE } from "@/lib/render/options";
import { mockModel } from "../helpers/mock-model";

const claude: ModelConnector = { id: "My Claude", provider: "anthropic", model: "claude-sonnet-5-5", apiKey: "sk-ant-test", capabilities: { vision: true, json: true } };
const ollama: ModelConnector = { id: "Ollama", provider: "openai-compatible", baseUrl: "http://localhost:11434/v1", model: "llama3.2", capabilities: { vision: false, json: false } };

describe("translate", () => {
  const post = buildCustomPost({ name: "A", handle: "a", text: "Hello @bob!\nSee https://example.com #news $AAPL" });
  it("keeps mentions, hashtags, links and line breaks via tokens", async () => {
    const { model, prompts } = mockModel([
      JSON.stringify({ sourceLanguage: "English", translations: ["Hola ⟦0⟧!\nMira ⟦1⟧ ⟦2⟧ ⟦3⟧"] }),
    ]);
    const r = await generate({ task: "translate", input: { posts: [post], targetLanguage: "Spanish" }, connector: claude, model });
    const out = r.output.posts[0];
    expect(out.text).toBe("Hola @bob!\nMira example.com #news $AAPL");
    expect(out.entities.map((e) => e.text)).toEqual(["@bob", "example.com", "#news", "$AAPL"]);
    for (const e of out.entities) expect(Array.from(out.text).slice(e.start, e.end).join("")).toBe(e.text);
    expect(r.output.sourceLanguage).toBe("English");
    expect(JSON.stringify(prompts[0])).toContain("⟦0⟧");
    expect(r.usage).toEqual({ inputTokens: 10, outputTokens: 20 });
    expect(r.costUsd).toBeCloseTo((10 * 3 + 20 * 15) / 1e6);
  });
  it("retries when a token is lost", async () => {
    const { model, calls, prompts } = mockModel([
      JSON.stringify({ translations: ["Hola!\nMira ⟦1⟧ ⟦2⟧ ⟦3⟧"] }),
      JSON.stringify({ translations: ["Hola ⟦0⟧!\nMira ⟦1⟧ ⟦2⟧ ⟦3⟧"] }),
    ]);
    const r = await generate({ task: "translate", input: { posts: [post], targetLanguage: "es" }, connector: claude, model });
    expect(calls()).toBe(2);
    expect(r.attempts).toBe(2);
    expect(JSON.stringify(prompts[1])).toContain("⟦0⟧ must appear exactly once");
  });
  it("translates a whole thread in one call", async () => {
    const posts = [buildCustomPost({ name: "A", handle: "a", text: "one" }), buildCustomPost({ name: "A", handle: "a", text: "two" })];
    const { model } = mockModel([JSON.stringify({ sourceLanguage: "English", translations: ["uno", "dos"] })]);
    const r = await generate({ task: "translate", input: { posts, targetLanguage: "es" }, connector: claude, model });
    expect(r.output.posts.map((p) => p.text)).toEqual(["uno", "dos"]);
  });
  it("protect/restore round-trips", () => {
    const { masked, tokens } = protect(post.text, post.entities);
    expect(restore(masked, tokens).text).toBe(post.text);
  });
});

describe("caption", () => {
  it("returns three variants with normalized hashtags, streaming deltas", async () => {
    const reply = "```json\n" + JSON.stringify({ variants: [1, 2, 3].map((n) => ({ caption: `Caption ${n} via @a`, hashtags: ["#ai", "design tips"] })) }) + "\n```";
    const { model } = mockModel([reply]);
    let streamed = "";
    const r = await generate({ task: "caption", input: { text: "Post", author: "A", handle: "a", platform: "instagram", tone: "witty", hashtags: true }, connector: claude, model, onText: (d) => (streamed += d) });
    expect(streamed).toBe(reply);
    expect(r.output.variants).toHaveLength(3);
    expect(r.output.variants[0].hashtags).toEqual(["#ai", "#designtips"]);
  });
  it("fails clearly after repeated invalid output", async () => {
    const { model } = mockModel(["not json at all"]);
    await expect(generate({ task: "caption", input: { text: "Post", author: "A", handle: "a", platform: "tiktok", tone: "fun", hashtags: false }, connector: claude, model })).rejects.toThrow(/invalid after 3 tries/);
  });
});

describe("alt text", () => {
  it("sends the image to vision models", async () => {
    const { model, prompts } = mockModel([JSON.stringify({ alt: "Image of a post by A (@a) saying hello." })]);
    const r = await generate({ task: "alt-text", input: { text: "hello", author: "A", handle: "a", imageDataUri: "data:image/png;base64,iVBORw0KGgo=" }, connector: claude, model });
    expect(r.output.usedVision).toBe(true);
    expect(JSON.stringify(prompts[0])).toContain('"mediaType":"image/png"');
  });
  it("falls back to text for non-vision connectors", async () => {
    const { model, prompts } = mockModel([JSON.stringify({ alt: "Image of a post by A (@a) saying hello." })]);
    const r = await generate({ task: "alt-text", input: { text: "hello", author: "A", handle: "a", imageDataUri: "data:image/png;base64,iVBORw0KGgo=" }, connector: ollama, model });
    expect(r.output.usedVision).toBe(false);
    expect(JSON.stringify(prompts[0])).not.toContain('"mediaType":"image/png"');
    expect(r.costUsd).toBeUndefined();
  });
});

describe("carousel planner", () => {
  const posts = [
    { id: "1", text: "First post of the thread." },
    { id: "2", text: "Second post. It is a bit longer than the first one." },
  ];
  it("validates coverage and ids", async () => {
    const good = { title: { title: "A thread", subtitle: "about things" }, slides: [{ items: [{ postId: "1", text: posts[0].text }] }, { items: [{ postId: "2", text: posts[1].text }] }], summary: "Done." };
    const bad = { ...good, slides: [{ items: [{ postId: "9", text: "x" }] }] };
    const { model, calls } = mockModel([JSON.stringify(bad), JSON.stringify(good)]);
    const r = await generate({ task: "carousel-plan", input: { posts, maxChars: 200, title: true, summary: true }, connector: claude, model });
    expect(calls()).toBe(2);
    expect(r.output.slides).toHaveLength(2);
    expect(r.output.title?.title).toBe("A thread");
    expect(r.output.summary).toBe("Done.");
  });
});

describe("hook & summary", () => {
  it("returns hook and summary", async () => {
    const { model } = mockModel([JSON.stringify({ hook: "You won't believe this tip", summary: "A short tip about design." })]);
    const r = await generate({ task: "hook-summary", input: { author: "A", handle: "a", texts: ["tip"] }, connector: claude, model });
    expect(r.output.hook).toMatch(/tip/);
  });
});

describe("style suggestion", () => {
  it("rejects invalid JSON, retries, and maps to a style patch", async () => {
    const { model, calls } = mockModel([
      JSON.stringify({ theme: "purple", background: { type: "solid", color: "red" } }),
      JSON.stringify({ theme: "dark", layout: "quote", background: { type: "preset", id: "dusk" }, reason: "Moody" }),
    ]);
    const r = await generate({ task: "style-suggestion", input: { text: "Late night thoughts" }, connector: claude, model });
    expect(calls()).toBe(2);
    const style = mergeStyle(DEFAULT_STYLE, suggestionToPatch(r.output));
    expect(style.theme).toBe("dark");
    expect(style.layout).toBe("quote");
    expect(style.background.gradient.stops[0]).toBe("#1E1B4B");
  });
});

describe("connector plumbing", () => {
  it("test button reports reply and latency", async () => {
    const { model } = mockModel(["PostFrame connected."]);
    const r = await testConnector(claude, { model });
    expect(r.reply).toBe("PostFrame connected.");
    expect(r.latencyMs).toBeGreaterThanOrEqual(0);
  });
  it("humanizes provider errors", () => {
    const mk = (statusCode: number, body = "") => new APICallError({ message: "x", url: "u", requestBodyValues: {}, statusCode, responseBody: body, isRetryable: false });
    expect(humanizeError(mk(401), claude).message).toMatch(/Invalid API key/);
    expect(humanizeError(mk(404), claude).message).toMatch(/Model not found/);
    expect(humanizeError(new TypeError("fetch failed"), ollama).message).toMatch(/Is Ollama running/);
    expect(humanizeError(new Error("bad sk-ant-abcdefghijklmnop"), claude).message).not.toContain("abcdefgh");
  });
  it("picks browser-direct vs relay", () => {
    expect(callsFromBrowser(claude)).toBe(true);
    expect(callsFromBrowser({ ...claude, provider: "groq" })).toBe(false);
    expect(callsFromBrowser(ollama)).toBe(true);
    expect(callsFromBrowser({ ...ollama, baseUrl: "https://gateway.example.com/v1" })).toBe(false);
    expect(callsFromBrowser({ ...claude, origin: "server" })).toBe(false);
  });
  it("estimates cost from the price table", () => {
    expect(estimateCost("openai", "gpt-5-mini-2025", 1_000_000, 0)).toBe(0.25);
    expect(estimateCost("openai-compatible", "llama3", 100, 100)).toBeUndefined();
  });
  it("extractJson tolerates chatter", () => {
    expect(extractJson('Sure! {"a": 1} Hope that helps')).toEqual({ a: 1 });
  });
});

describe("streaming against an OpenAI-compatible server", () => {
  const conn = (baseUrl: string): ModelConnector => ({ id: "stub", provider: "openai-compatible", baseUrl, model: "stub-small", capabilities: { vision: false, json: false } });

  it("streams text, parses output and reports usage", async () => {
    const { startStubOpenAI } = await import("../helpers/stub-openai");
    const stub = await startStubOpenAI();
    try {
      let streamed = "";
      const r = await generate({ task: "caption", input: { text: "Hello", author: "A", handle: "a", platform: "tiktok" }, connector: conn(stub.url), onText: (d) => (streamed += d) });
      expect(r.output.variants).toHaveLength(3);
      expect(streamed).toContain("Stub caption 1");
      expect(r.usage).toEqual({ inputTokens: 42, outputTokens: 17 });
    } finally {
      await stub.close();
    }
  });

  it("surfaces the real error when a stream fails", async () => {
    const err = await generate({ task: "style-suggestion", input: { text: "x" }, connector: conn("http://127.0.0.1:1/v1"), onText: () => {}, maxRetries: 0 }).catch((e: AiError) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).kind).toBe("unreachable");
  });
});
