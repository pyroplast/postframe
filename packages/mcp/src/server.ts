import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PostFrameApi, type FileResult } from "./api.js";

export interface ServerOptions {
  api: PostFrameApi;
  /** Where videos, ZIPs and PDFs are saved (images are also returned inline). */
  outputDir: string;
}

const styleArgs = {
  preset: z.string().optional().describe("Name of a preset saved in the PostFrame editor."),
  size: z.string().regex(/^\d{2,4}x\d{1,4}$/).optional().describe("Output size, e.g. 1080x1350 (Instagram portrait), 1080x1920 (story), 1200x675 (X). Wx0 = automatic height."),
  theme: z.enum(["light", "dim", "dark"]).optional(),
};

async function save(dir: string, f: FileResult): Promise<string> {
  await mkdir(dir, { recursive: true });
  const path = join(resolve(dir), f.filename);
  await writeFile(path, f.data);
  return path;
}

const b64 = (d: Uint8Array) => Buffer.from(d).toString("base64");

export function createServer({ api, outputDir }: ServerOptions): McpServer {
  const server = new McpServer({ name: "postframe", version: "0.1.0" });

  server.registerTool(
    "render_post",
    {
      title: "Render post as image",
      description: "Render a public X post (URL or ID) as a styled image card. Returns the image and saves it to the output folder.",
      inputSchema: { url: z.string().describe("Post URL (x.com/…/status/…) or numeric ID."), format: z.enum(["png", "jpeg", "webp"]).default("png"), ...styleArgs },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ url, format, preset, size, theme }) => {
      const f = await api.renderPost({ url, format, preset, size, theme });
      const path = await save(outputDir, f);
      return {
        content: [
          { type: "image", data: b64(f.data), mimeType: f.mime },
          { type: "text", text: `Saved to ${path}${f.source ? `\nOriginal post: ${f.source}` : ""}` },
        ],
      };
    },
  );

  server.registerTool(
    "render_thread",
    {
      title: "Render thread",
      description: "Render an X thread as a numbered carousel (ZIP of slides), a PDF, one tall image, or a ZIP of separate images. Saves the file and returns its path.",
      inputSchema: {
        url: z.string().describe("URL of a post in the thread (the last post finds the most)."),
        output: z.enum(["carousel", "pdf", "tall", "images"]).default("carousel"),
        title: z.string().optional().describe("Optional cover slide title."),
        summary: z.string().optional().describe("Optional end card summary."),
        ...styleArgs,
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ url, output, title, summary, preset, size, theme }) => {
      const f = await api.renderThread({ url, output, title, summary, preset, size, theme });
      const path = await save(outputDir, f);
      const content: ({ type: "image"; data: string; mimeType: string } | { type: "text"; text: string })[] = [];
      if (f.mime.startsWith("image/")) content.push({ type: "image", data: b64(f.data), mimeType: f.mime });
      content.push({ type: "text", text: `Saved ${output} to ${path} (${Math.round(f.data.byteLength / 1024)} KB).` });
      return { content };
    },
  );

  server.registerTool(
    "post_to_video",
    {
      title: "Post to video",
      description: "Turn an X post into a short MP4 (vertical 1080x1920 or square 1080x1080). If the post has a video, it is included with its sound. Saves the MP4 and returns its path.",
      inputSchema: {
        url: z.string().describe("Post URL or ID."),
        size: z.enum(["1080x1920", "1080x1080"]).default("1080x1920"),
        duration: z.number().min(5).max(30).default(8).describe("Seconds."),
        animation: z.enum(["fade", "slide", "typewriter"]).default("fade"),
        background: z.enum(["zoom", "drift", "static"]).default("zoom"),
        preset: styleArgs.preset,
        theme: styleArgs.theme,
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ url, size, duration, animation, background, preset, theme }) => {
      const f = await api.renderVideo({ url, preset, theme, options: { size, duration, animation, background } });
      const path = await save(outputDir, f);
      return { content: [{ type: "text", text: `Saved video to ${path} (${Math.round(f.data.byteLength / 1024)} KB, ${duration}s, ${size}).${f.source ? `\nOriginal post: ${f.source}` : ""}` }] };
    },
  );

  server.registerTool(
    "translate_post",
    {
      title: "Translate post",
      description: "Translate an X post with the PostFrame server's model (keeps mentions, hashtags and links). Optionally render the translated post as an image labelled 'Translated from …'.",
      inputSchema: {
        url: z.string().describe("Post URL or ID."),
        language: z.string().describe("Target language, e.g. Spanish."),
        render: z.boolean().default(false).describe("Also return an image of the translated post."),
        connectorId: z.string().optional().describe("Server connector, e.g. server:anthropic (defaults to the server's default)."),
        ...styleArgs,
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ url, language, render, connectorId, preset, size, theme }) => {
      const { post } = await api.getPost(url);
      const r = await api.ai<{ sourceLanguage: string; posts: { id: string; text: string; entities: unknown[] }[] }>("translate", { posts: [{ id: post.id, text: post.text, entities: post.entities }], targetLanguage: language }, connectorId);
      const t = r.output.posts[0];
      const content: ({ type: "image"; data: string; mimeType: string } | { type: "text"; text: string })[] = [{ type: "text", text: `${t.text}\n\n(Translated from ${r.output.sourceLanguage} by ${r.connector.model}. Original: ${post.url})` }];
      if (render) {
        const translated = { ...post, text: t.text, entities: t.entities, translatedFrom: r.output.sourceLanguage };
        const f = await api.renderPost({ post: translated, preset, size, theme, style: { show: { translatedLabel: true } } });
        content.unshift({ type: "image", data: b64(f.data), mimeType: f.mime });
        content.push({ type: "text", text: `Saved to ${await save(outputDir, f)}` });
      }
      return { content };
    },
  );

  server.registerTool(
    "write_caption",
    {
      title: "Write captions",
      description: "Write three caption variants for reposting an X post on Instagram, TikTok or LinkedIn, using the PostFrame server's model.",
      inputSchema: {
        url: z.string().describe("Post URL or ID."),
        platform: z.enum(["instagram", "tiktok", "linkedin"]).default("instagram"),
        tone: z.string().default("friendly"),
        hashtags: z.boolean().default(true),
        language: z.string().optional(),
        connectorId: z.string().optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ url, platform, tone, hashtags, language, connectorId }) => {
      const { post } = await api.getPost(url);
      const r = await api.ai<{ variants: { caption: string; hashtags: string[] }[] }>("caption", { text: post.text, author: post.author.name, handle: post.author.handle, platform, tone, hashtags, language }, connectorId);
      const text = r.output.variants.map((v, i) => `${i + 1}. ${v.caption}${v.hashtags.length ? `\n${v.hashtags.join(" ")}` : ""}`).join("\n\n");
      return { content: [{ type: "text", text: `${text}\n\nCredit the original: ${post.url}` }] };
    },
  );

  return server;
}
