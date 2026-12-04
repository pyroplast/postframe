import { MockLanguageModelV4 } from "ai/test";
import { simulateReadableStream } from "ai";

const usage = (i = 10, o = 20) => ({
  inputTokens: { total: i, noCache: i, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: o, text: o, reasoning: undefined },
});

/** A mock model that returns the given replies in order (last one repeats). Records prompts. */
export function mockModel(replies: string[]) {
  let n = 0;
  const prompts: unknown[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (opts) => {
      prompts.push(opts.prompt);
      const text = replies[Math.min(n++, replies.length - 1)];
      return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: undefined }, usage: usage(), warnings: [] };
    },
    doStream: async (opts) => {
      prompts.push(opts.prompt);
      const text = replies[Math.min(n++, replies.length - 1)];
      const parts = text.match(/[\s\S]{1,7}/g) ?? [""];
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t" },
            ...parts.map((delta) => ({ type: "text-delta" as const, id: "t", delta })),
            { type: "text-end", id: "t" },
            { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage: usage() },
          ],
        }),
      };
    },
  });
  return { model, prompts, calls: () => n };
}
