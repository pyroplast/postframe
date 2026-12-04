import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { PostFrameApi } from "../src/api";
import { createServer } from "../src/server";

const POST = { id: "20", url: "https://x.com/jack/status/20", text: "just setting up my twttr", entities: [], isCustom: false, author: { name: "jack", handle: "jack" } };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

function fakeFetch(log: { url: string; body?: unknown; auth?: string | null }[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    log.push({ url, body, auth: new Headers(init?.headers).get("authorization") });
    const file = (mime: string, name: string) => new Response(PNG, { headers: { "content-type": mime, "content-disposition": `inline; filename="${name}"`, "x-postframe-source": POST.url } });
    if (url.endsWith("/api/v1/render")) return file("image/png", "postframe_jack_20.png");
    if (url.endsWith("/api/v1/thread")) return file(body.output === "pdf" ? "application/pdf" : "application/zip", `t.${body.output === "pdf" ? "pdf" : "zip"}`);
    if (url.endsWith("/api/v1/video")) return file("video/mp4", "postframe_jack_20.mp4");
    if (url.includes("/api/v1/post/")) return Response.json({ post: POST, warnings: [] });
    if (url.endsWith("/api/v1/ai/translate")) return Response.json({ output: { sourceLanguage: "English", posts: [{ id: "20", text: "acabo de configurar mi twttr", entities: [] }] }, usage: {}, connector: { id: "server:anthropic", model: "claude-haiku-5-5" } });
    if (url.endsWith("/api/v1/ai/caption")) return Response.json({ output: { variants: [1, 2, 3].map((n) => ({ caption: `Caption ${n}`, hashtags: ["#history"] })) }, usage: {}, connector: { id: "server:openai", model: "gpt-5-mini" } });
    return Response.json({ error: "Invalid or revoked API key." }, { status: 401 });
  }) as typeof fetch;
}

async function connect(log: Parameters<typeof fakeFetch>[0], outputDir: string) {
  const server = createServer({ api: new PostFrameApi({ baseUrl: "http://pf.test/", apiKey: "pf_test", fetch: fakeFetch(log) }), outputDir });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe("PostFrame MCP server", () => {
  it("lists the five tools with input schemas", async () => {
    const client = await connect([], tmpdir());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["post_to_video", "render_post", "render_thread", "translate_post", "write_caption"]);
    const render = tools.find((t) => t.name === "render_post")!;
    expect(render.inputSchema.required).toEqual(["url"]);
  });

  it("render_post returns the image inline, saves it and sends the API key", async () => {
    const log: Parameters<typeof fakeFetch>[0] = [];
    const dir = mkdtempSync(join(tmpdir(), "pf-mcp-"));
    const client = await connect(log, dir);
    const r = await client.callTool({ name: "render_post", arguments: { url: "https://x.com/jack/status/20", size: "1080x1350" } });
    const content = r.content as { type: string; data?: string; text?: string }[];
    expect(content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
    expect(Buffer.from(content[0].data!, "base64")).toEqual(Buffer.from(PNG));
    expect(content[1].text).toContain(join(dir, "postframe_jack_20.png"));
    expect(readFileSync(join(dir, "postframe_jack_20.png"))).toEqual(Buffer.from(PNG));
    expect(log[0]).toMatchObject({ url: "http://pf.test/api/v1/render", auth: "Bearer pf_test", body: { url: "https://x.com/jack/status/20", size: "1080x1350", format: "png" } });
  });

  it("render_thread and post_to_video save files", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pf-mcp-"));
    const client = await connect([], dir);
    const t = await client.callTool({ name: "render_thread", arguments: { url: "20", output: "pdf" } });
    expect((t.content as { text: string }[])[0].text).toContain("t.pdf");
    const v = await client.callTool({ name: "post_to_video", arguments: { url: "20", duration: 6 } });
    expect((v.content as { text: string }[])[0].text).toMatch(/postframe_jack_20\.mp4.*6s, 1080x1920/);
  });

  it("translate_post and write_caption use the server's model", async () => {
    const log: Parameters<typeof fakeFetch>[0] = [];
    const client = await connect(log, mkdtempSync(join(tmpdir(), "pf-mcp-")));
    const t = await client.callTool({ name: "translate_post", arguments: { url: "20", language: "Spanish", render: true } });
    const tc = t.content as { type: string; text?: string }[];
    expect(tc[0].type).toBe("image");
    expect(tc[1].text).toContain("acabo de configurar mi twttr");
    expect(log.find((l) => l.url.endsWith("/api/v1/render"))?.body).toMatchObject({ post: { translatedFrom: "English" }, style: { show: { translatedLabel: true } } });
    const c = await client.callTool({ name: "write_caption", arguments: { url: "20", platform: "linkedin" } });
    expect((c.content as { text: string }[])[0].text).toMatch(/1\. Caption 1\n#history[\s\S]*Credit the original: https:\/\/x\.com\/jack\/status\/20/);
  });

  it("reports API errors as tool errors", async () => {
    const server = createServer({ api: new PostFrameApi({ baseUrl: "http://pf.test", fetch: (async () => Response.json({ error: "Invalid or revoked API key." }, { status: 401 })) as typeof fetch }), outputDir: tmpdir() });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "1" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const r = await client.callTool({ name: "render_post", arguments: { url: "20" } });
    expect(r.isError).toBe(true);
    expect((r.content as { text: string }[])[0].text).toContain("Invalid or revoked API key.");
  });
});
