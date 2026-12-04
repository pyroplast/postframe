import { TASKS } from "@/lib/ai/types";

/** OpenAPI 3.1 description of /api/v1. Served at /api/v1/openapi.json and rendered at /docs. */
export function openApiSpec(serverUrl = "/") {
  const styleRef = {
    preset: { type: "string", description: "Name of a preset saved in the editor (presets sync to the server)." },
    style: { type: "object", description: "Partial style merged over the preset (same shape as the editor's style JSON)." },
    size: { type: "string", example: "1080x1350", description: "Output size WxH; use Wx0 for automatic height." },
    theme: { type: "string", enum: ["light", "dim", "dark", "custom"] },
    scale: { type: "integer", enum: [1, 2, 3] },
  };
  const postRef = {
    url: { type: "string", example: "https://x.com/jack/status/20" },
    id: { type: "string", example: "20" },
    custom: { type: "object", description: "Manual post: { name, handle, text, … }. Labelled as a custom post in metadata." },
  };
  const err = { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
  const errors = { "400": err, "401": err, "404": err, "429": { ...err, description: "Rate limit exceeded (see X-RateLimit-* headers)" }, "500": err };
  return {
    openapi: "3.1.0",
    info: {
      title: "PostFrame API",
      version: "1.0.0",
      description: "Render public X posts as images, carousels, PDFs and videos, and run AI tasks with your own models. Every rendered file carries a link to the original post in its metadata.",
    },
    servers: [{ url: serverUrl }],
    security: [{ bearer: [] }],
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "API key from `npm run api-key -- create <name>` (format pf_…). `x-api-key` header also works." } },
      schemas: { Error: { type: "object", properties: { error: { type: "string" } }, required: ["error"] } },
    },
    paths: {
      "/api/v1/render/{postId}": {
        get: {
          summary: "Render a post as an image",
          operationId: "renderPostById",
          parameters: [
            { name: "postId", in: "path", required: true, schema: { type: "string" }, description: "Post ID, or a URL-encoded post URL." },
            { name: "preset", in: "query", schema: { type: "string" } },
            { name: "format", in: "query", schema: { type: "string", enum: ["png", "jpeg", "webp", "svg", "html"], default: "png" } },
            { name: "size", in: "query", schema: { type: "string", example: "1080x1350" } },
            { name: "theme", in: "query", schema: { type: "string", enum: ["light", "dim", "dark"] } },
            { name: "scale", in: "query", description: "Pixel density. Defaults to 1 when size is given (exact pixels), else the preset's scale.", schema: { type: "integer", enum: [1, 2, 3] } },
          ],
          responses: { "200": { description: "The image", content: { "image/png": {}, "image/jpeg": {}, "image/webp": {}, "image/svg+xml": {}, "text/html": {} } }, ...errors },
        },
      },
      "/api/v1/render": {
        post: {
          summary: "Render a post (by URL, ID, full post JSON or custom post)",
          operationId: "renderPost",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { ...postRef, ...styleRef, format: { type: "string", enum: ["png", "jpeg", "webp", "svg", "html"], default: "png" }, alt: { type: "string" } } } } } },
          responses: { "200": { description: "The image", content: { "image/png": {} } }, ...errors },
        },
      },
      "/api/v1/thread": {
        post: {
          summary: "Render a thread as a tall image, image ZIP, carousel ZIP or PDF",
          operationId: "renderThread",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    url: { type: "string", description: "Any post of the thread (the last one finds the most)." },
                    id: { type: "string" },
                    posts: { type: "array", items: { type: "object" }, description: "Explicit, ordered posts (as returned by GET /api/v1/post)." },
                    output: { type: "string", enum: ["tall", "images", "carousel", "pdf"], default: "carousel" },
                    title: { type: "string" },
                    subtitle: { type: "string" },
                    summary: { type: "string" },
                    numbers: { type: "boolean", default: true },
                    ...styleRef,
                  },
                },
              },
            },
          },
          responses: { "200": { description: "PNG, ZIP or PDF", content: { "image/png": {}, "application/zip": {}, "application/pdf": {} } }, ...errors },
        },
      },
      "/api/v1/video": {
        post: {
          summary: "Render a post (or thread slideshow) as an MP4",
          operationId: "renderVideo",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ...postRef,
                    kind: { type: "string", enum: ["post", "thread"], default: "post" },
                    options: {
                      type: "object",
                      properties: {
                        size: { type: "string", enum: ["1080x1920", "1080x1080"] },
                        duration: { type: "number", minimum: 5, maximum: 30 },
                        animation: { type: "string", enum: ["fade", "slide", "typewriter"] },
                        background: { type: "string", enum: ["zoom", "drift", "static"] },
                        includeVideo: { type: "boolean" },
                        keepVideoAudio: { type: "boolean" },
                        musicVolume: { type: "number" },
                        slideSeconds: { type: "number" },
                        transition: { type: "string", enum: ["fade", "slideleft", "none"] },
                      },
                    },
                    cues: { type: "array", items: { type: "object", properties: { start: { type: "number" }, end: { type: "number" }, text: { type: "string" } } }, description: "Subtitles to draw." },
                    title: { type: "string" },
                    summary: { type: "string" },
                    preset: styleRef.preset,
                    style: styleRef.style,
                    theme: styleRef.theme,
                  },
                },
              },
              "multipart/form-data": { schema: { type: "object", properties: { payload: { type: "string", description: "The JSON body above." }, music: { type: "string", format: "binary" } } } },
            },
          },
          responses: { "200": { description: "The video", content: { "video/mp4": {} } }, ...errors },
        },
      },
      "/api/v1/ai/{task}": {
        post: {
          summary: "Run an AI task with a server connector (or one you pass)",
          operationId: "runAiTask",
          parameters: [{ name: "task", in: "path", required: true, schema: { type: "string", enum: Object.keys(TASKS) } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    input: { type: "object", description: "Task input. translate: { posts: [{id,text,entities}], targetLanguage }. caption: { text, author, handle, platform: instagram|tiktok|linkedin, tone?, hashtags? }. alt-text: { text, author, handle, imageDataUri? }. carousel-plan: { posts: [{id,text}], maxChars?, title?, summary? }. hook-summary: { author, handle, texts: [] }. style-suggestion: { text }." },
                    connectorId: { type: "string", example: "server:anthropic" },
                    connector: { type: "object", description: "A full connector incl. apiKey (used for this request only)." },
                  },
                  required: ["input"],
                },
              },
            },
          },
          responses: { "200": { description: "Result with token usage and estimated cost" }, ...errors },
        },
      },
      "/api/v1/post/{postId}": {
        get: {
          summary: "Fetch a post as normalized JSON",
          operationId: "getPost",
          parameters: [{ name: "postId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "{ post, warnings }" }, ...errors },
        },
      },
    },
  } as const;
}
