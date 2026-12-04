import { z } from "zod";
import { generate } from "@/lib/ai/generate";
import { humanizeError } from "@/lib/ai/errors";
import { TASKS, type TaskId } from "@/lib/ai/types";
import { aiErrorResponse, connectorRef, resolveConnector } from "@/lib/server/ai-relay";

export const maxDuration = 300;

const body = connectorRef.extend({
  task: z.enum(Object.keys(TASKS) as [TaskId, ...TaskId[]]),
  input: z.unknown(),
  stream: z.boolean().default(false),
});

/**
 * Stateless relay for providers that don't allow browser calls. The key arrives in the
 * request body, is used once, and is never stored or logged.
 * With stream=true the response is NDJSON: {"type":"text","delta"}… then {"type":"result"} or {"type":"error"}.
 */
export async function POST(req: Request) {
  let b: z.infer<typeof body>;
  try {
    b = body.parse(await req.json());
  } catch (e) {
    return Response.json({ error: `Invalid request: ${(e as Error).message.slice(0, 300)}` }, { status: 400 });
  }
  let connector;
  try {
    connector = resolveConnector(b);
  } catch (e) {
    return aiErrorResponse(e);
  }
  if (!b.stream) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- input is validated by the task's own zod schema inside generate()
      const r = await generate({ task: b.task, input: b.input as any, connector, signal: req.signal });
      return Response.json({ ...r, connector: { id: connector.id, provider: connector.provider, model: connector.model } }, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      return aiErrorResponse(humanizeError(e, connector));
    }
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- validated inside generate()
        const r = await generate({ task: b.task, input: b.input as any, connector, signal: req.signal, onText: (delta) => send({ type: "text", delta }) });
        send({ type: "result", result: { ...r, connector: { id: connector.id, provider: connector.provider, model: connector.model } } });
      } catch (e) {
        const err = humanizeError(e, connector);
        send({ type: "error", error: err.message, kind: err.kind });
      } finally {
        ctrl.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
