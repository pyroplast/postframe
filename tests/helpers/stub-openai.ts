import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A tiny OpenAI-compatible server for tests (stands in for Ollama / LM Studio).
 * It answers each PostFrame task with valid JSON derived from the prompt, so
 * the real parsing, retry and streaming paths run end to end.
 */
type Msg = { role: string; content: string | { type: string; text?: string }[] };

function textOf(m: Msg): string {
  return typeof m.content === "string" ? m.content : m.content.map((p) => p.text ?? "").join("\n");
}

export function stubReply(messages: Msg[]): string {
  const system = messages.filter((m) => m.role === "system").map(textOf).join("\n");
  const userText = messages.filter((m) => m.role === "user").map(textOf).join("\n");
  if (/translator/i.test(system)) {
    const lang = /Target language: (.+)/.exec(userText)?.[1] ?? "?";
    const items = JSON.parse(userText.slice(userText.indexOf("["))) as string[];
    return JSON.stringify({ sourceLanguage: "English", translations: items.map((t) => `[${lang}] ${t}`) });
  }
  if (/caption/i.test(system))
    return JSON.stringify({ variants: [1, 2, 3].map((n) => ({ caption: `Stub caption ${n}`, hashtags: ["postframe", `tag${n}`] })) });
  if (/alt text/i.test(system)) return JSON.stringify({ alt: "A post card with a short message from the stub model, shown on a gradient background." });
  if (/hook/i.test(system)) return JSON.stringify({ hook: "Stub hook", summary: "Stub summary of the thread." });
  if (/carousel/i.test(system)) return JSON.stringify({ title: null, slides: [] });
  if (/designer/i.test(system)) return JSON.stringify({ theme: "dark", background: { type: "preset", id: "aurora" }, reason: "Calm and techy." });
  return "PostFrame connected.";
}

export interface StubServer {
  url: string;
  requests: { path: string; auth?: string }[];
  close: () => Promise<void>;
}

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };

export async function startStubOpenAI(port = 0): Promise<StubServer> {
  const requests: StubServer["requests"] = [];
  const server: Server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    requests.push({ path: req.url ?? "", auth: req.headers.authorization });
    if (req.url?.endsWith("/models")) {
      res.writeHead(200, { ...cors, "content-type": "application/json" });
      return res.end(JSON.stringify({ object: "list", data: [{ id: "stub-small" }, { id: "stub-large" }] }));
    }
    if (req.url?.endsWith("/audio/transcriptions")) {
      for await (const _ of req) void _;
      res.writeHead(200, { ...cors, "content-type": "application/json" });
      return res.end(JSON.stringify({ text: "Hello there. Second part.", duration: 4, segments: [{ start: 0.2, end: 1.8, text: " Hello there." }, { start: 2, end: 3.6, text: " Second part." }] }));
    }
    if (!req.url?.endsWith("/chat/completions")) return res.writeHead(404, cors).end();
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw) as { model: string; messages: Msg[]; stream?: boolean };
    const reply = stubReply(body.messages);
    const usage = { prompt_tokens: 42, completion_tokens: 17, total_tokens: 59 };
    const base = { id: "chatcmpl-stub", created: Math.floor(Date.now() / 1000), model: body.model };
    if (body.stream) {
      res.writeHead(200, { ...cors, "content-type": "text/event-stream" });
      const parts = reply.match(/.{1,24}/gs) ?? [reply];
      for (const p of parts) res.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: p }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage })}\n\n`);
      return res.end("data: [DONE]\n\n");
    }
    res.writeHead(200, { ...cors, "content-type": "application/json" });
    res.end(JSON.stringify({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: reply }, finish_reason: "stop" }], usage }));
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const { port: p } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${p}/v1`, requests, close: () => new Promise((r) => server.close(() => r())) };
}
