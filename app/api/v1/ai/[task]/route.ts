import { z } from "zod";
import { generate } from "@/lib/ai/generate";
import { TASKS, type TaskId } from "@/lib/ai/types";
import { connectorRef, resolveConnector, aiErrorResponse } from "@/lib/server/ai-relay";
import { apiError, v1 } from "@/lib/server/api";

export const maxDuration = 300;

const body = connectorRef.extend({ input: z.unknown() });

/**
 * POST /api/v1/ai/{task} — { input, connectorId? | connector? }. Uses a server connector from .env by
 * default (DEFAULT_AI_PROVIDER). Tasks: translate, caption, alt-text, carousel-plan, hook-summary, style-suggestion.
 */
export const POST = v1<RouteContext<"/api/v1/ai/[task]">>(async (req, ctx) => {
  const { task } = await ctx.params;
  if (!(task in TASKS)) return apiError(`Unknown task "${task}". Use one of: ${Object.keys(TASKS).join(", ")}.`, 404);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(`Invalid body: ${parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ")}`);
  try {
    const c = resolveConnector(parsed.data);
    // `input` is validated by the task's own Zod schema inside generate().
    const r = await generate({ task: task as TaskId, input: parsed.data.input as never, connector: c, signal: req.signal });
    return Response.json({ task, output: r.output, usage: r.usage, costUsd: r.costUsd, latencyMs: r.latencyMs, attempts: r.attempts, connector: { id: c.id, provider: c.provider, model: c.model } });
  } catch (e) {
    return aiErrorResponse(e);
  }
});
