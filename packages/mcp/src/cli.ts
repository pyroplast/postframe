#!/usr/bin/env node
import { createServer as createHttpServer } from "node:http";
import { join } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { PostFrameApi } from "./api.js";
import { createServer } from "./server.js";

const env = process.env;
const api = new PostFrameApi({ baseUrl: env.POSTFRAME_URL ?? "http://localhost:3000", apiKey: env.POSTFRAME_API_KEY });
const outputDir = env.POSTFRAME_OUTPUT_DIR ?? join(process.cwd(), "postframe-output");
const args = process.argv.slice(2);

if (args.includes("--http")) {
  // Streamable HTTP, stateless: a fresh server + transport per request.
  const port = Number(args[args.indexOf("--http") + 1]) || Number(env.MCP_PORT ?? 3333);
  const host = env.MCP_HOST ?? "127.0.0.1";
  createHttpServer(async (req, res) => {
    if (!req.url?.startsWith("/mcp")) {
      res.writeHead(404).end("Not found. The MCP endpoint is /mcp.");
      return;
    }
    const server = createServer({ api, outputDir });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  }).listen(port, host, () => console.error(`PostFrame MCP (streamable HTTP) on http://${host}:${port}/mcp → ${env.POSTFRAME_URL ?? "http://localhost:3000"}`));
} else {
  const server = createServer({ api, outputDir });
  await server.connect(new StdioServerTransport());
  console.error("PostFrame MCP running on stdio");
}
