import { generateText, streamText, type LanguageModel, type ModelMessage } from "ai";
import { createModel, callsFromBrowser } from "./providers";
import { humanizeError } from "./errors";
import { estimateCost } from "./prices";
import { TASK_DEFS, InvalidOutputError, type TaskIO } from "./tasks";
import { AiError, type ModelConnector, type TaskId, type TaskResult, type Usage } from "./types";

export interface GenerateOptions<T extends TaskId> {
  task: T;
  input: TaskIO[T]["input"];
  connector: ModelConnector;
  /** Stream text deltas as they arrive. */
  onText?: (delta: string) => void;
  signal?: AbortSignal;
  /** Per attempt. Default 90 s (local models can be slow). */
  timeoutMs?: number;
  /** Network retries on 429/5xx, handled by the AI SDK. Default 2. */
  maxRetries?: number;
  /** Injected model (tests) or fetch (relay). */
  model?: LanguageModel;
  fetchImpl?: typeof fetch;
  /** True when running in a browser (adds provider-specific CORS headers). */
  browser?: boolean;
}

/**
 * Runs one AI task against the user's own model connector. Validates the output
 * and retries with feedback when it is invalid (bad JSON, schema mismatch, lost tokens).
 */
export async function generate<T extends TaskId>(opts: GenerateOptions<T>): Promise<TaskResult<TaskIO[T]["output"]>> {
  const def = TASK_DEFS[opts.task];
  const parsedInput = def.input.safeParse(opts.input);
  if (!parsedInput.success) throw new AiError(`Invalid input for ${opts.task}: ${parsedInput.error.issues[0]?.message}`, "config");
  const input = parsedInput.data as TaskIO[T]["parsed"];
  const c = opts.connector;
  const model = opts.model ?? createModel(c, { browser: opts.browser, fetchImpl: opts.fetchImpl });
  const { system, messages: baseMessages } = (def.messages as (i: TaskIO[T]["parsed"], c: ModelConnector) => { system: string; messages: ModelMessage[] })(input, c);

  const started = Date.now();
  const usage: Usage = {};
  let messages = baseMessages;
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= def.maxAttempts; attempt++) {
    let text: string;
    try {
      const signal = opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(opts.timeoutMs ?? 90_000)]) : AbortSignal.timeout(opts.timeoutMs ?? 90_000);
      const common = { model, system, messages, abortSignal: signal, maxRetries: opts.maxRetries ?? 2, temperature: opts.task === "translate" ? 0.2 : 0.7 };
      if (opts.onText) {
        let streamError: unknown;
        const r = streamText({
          ...common,
          onError: ({ error }) => {
            streamError ??= error;
          },
        });
        text = "";
        for await (const d of r.textStream) {
          text += d;
          opts.onText(d);
        }
        if (streamError) throw streamError;
        const u = await Promise.resolve(r.usage).catch((e: unknown) => {
          throw streamError ?? e;
        });
        add(usage, u.inputTokens, u.outputTokens);
      } else {
        const r = await generateText(common);
        text = r.text;
        add(usage, r.usage.inputTokens, r.usage.outputTokens);
      }
    } catch (e) {
      throw humanizeError(e, c);
    }
    try {
      let output = (def.parse as (t: string, i: TaskIO[T]["parsed"]) => TaskIO[T]["output"])(text, input);
      if (opts.task === "alt-text") {
        const i = input as TaskIO["alt-text"]["parsed"];
        output = { ...(output as TaskIO["alt-text"]["output"]), usedVision: c.capabilities.vision && !!i.imageDataUri } as TaskIO[T]["output"];
      }
      return { output, text, usage, costUsd: estimateCost(c.provider, c.model, usage.inputTokens, usage.outputTokens), latencyMs: Date.now() - started, attempts: attempt };
    } catch (e) {
      if (!(e instanceof InvalidOutputError)) throw e;
      lastError = e;
      messages = [
        ...baseMessages,
        { role: "assistant", content: text.slice(0, 8000) },
        { role: "user", content: `That reply was rejected: ${e.message}\nAnswer again with only the corrected JSON.` },
      ];
    }
  }
  throw new AiError(`The model's answer was invalid after ${def.maxAttempts} tries: ${lastError?.message}`, "invalid-output");
}

function add(u: Usage, i?: number, o?: number) {
  if (i != null) u.inputTokens = (u.inputTokens ?? 0) + i;
  if (o != null) u.outputTokens = (u.outputTokens ?? 0) + o;
}

/** Sends a tiny prompt and reports latency and the reply (the "Test" button). */
export async function testConnector(c: ModelConnector, opts: { model?: LanguageModel; fetchImpl?: typeof fetch; browser?: boolean } = {}): Promise<{ reply: string; latencyMs: number; usage: Usage; costUsd?: number }> {
  const started = Date.now();
  try {
    const r = await generateText({
      model: opts.model ?? createModel(c, { browser: opts.browser, fetchImpl: opts.fetchImpl }),
      prompt: "Reply with exactly: PostFrame connected.",
      maxOutputTokens: 20,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(30_000),
    });
    const usage = { inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens };
    return { reply: r.text.trim(), latencyMs: Date.now() - started, usage, costUsd: estimateCost(c.provider, c.model, usage.inputTokens, usage.outputTokens) };
  } catch (e) {
    throw humanizeError(e, c);
  }
}

export { callsFromBrowser };
