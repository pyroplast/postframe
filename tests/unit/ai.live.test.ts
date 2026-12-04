/**
 * Live provider tests. Each block runs only when that provider's key is in the environment, e.g.
 *   ANTHROPIC_API_KEY=… npx vitest run tests/unit/ai.live.test.ts
 * Optional model overrides: ANTHROPIC_MODEL, OPENAI_MODEL, GOOGLE_MODEL, OPENROUTER_MODEL, MISTRAL_MODEL, GROQ_MODEL.
 * Local endpoint: OPENAI_COMPATIBLE_BASE_URL=http://localhost:11434/v1 OPENAI_COMPATIBLE_MODEL=llama3.2
 */
import { describe, expect, it } from "vitest";
import { generate, testConnector } from "@/lib/ai/generate";
import { PROVIDERS, type ModelConnector, type ProviderId } from "@/lib/ai/types";
import { buildCustomPost } from "@/lib/sources";

const env = process.env;
const live: { provider: ProviderId; key?: string; model?: string; baseUrl?: string; vision: boolean }[] = [
  { provider: "anthropic", key: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL, vision: true },
  { provider: "openai", key: env.OPENAI_API_KEY, model: env.OPENAI_MODEL, vision: true },
  { provider: "google", key: env.GOOGLE_GENERATIVE_AI_API_KEY, model: env.GOOGLE_MODEL, vision: true },
  { provider: "openrouter", key: env.OPENROUTER_API_KEY, model: env.OPENROUTER_MODEL, vision: false },
  { provider: "mistral", key: env.MISTRAL_API_KEY, model: env.MISTRAL_MODEL, vision: false },
  { provider: "groq", key: env.GROQ_API_KEY, model: env.GROQ_MODEL, vision: false },
  { provider: "openai-compatible", key: env.OPENAI_COMPATIBLE_BASE_URL ? (env.OPENAI_COMPATIBLE_API_KEY ?? "") : undefined, model: env.OPENAI_COMPATIBLE_MODEL, baseUrl: env.OPENAI_COMPATIBLE_BASE_URL, vision: false },
];

const post = buildCustomPost({ name: "Ada", handle: "ada", text: "Shipping a new feature today with @team 🚀\nRead more: https://example.com #launch" });

for (const p of live) {
  describe.skipIf(p.key === undefined)(`live: ${p.provider}`, () => {
    const c: ModelConnector = { id: `live-${p.provider}`, provider: p.provider, model: p.model || PROVIDERS[p.provider].defaultModel, apiKey: p.key || undefined, baseUrl: p.baseUrl, capabilities: { vision: p.vision, json: true } };
    it("answers the test prompt", async () => {
      const r = await testConnector(c);
      expect(r.reply.length).toBeGreaterThan(0);
    }, 60_000);
    it("translates and keeps entities", async () => {
      const r = await generate({ task: "translate", input: { posts: [post], targetLanguage: "Spanish" }, connector: c });
      const t = r.output.posts[0];
      expect(t.text).toContain("@team");
      expect(t.text).toContain("#launch");
      expect(t.text.split("\n").length).toBe(2);
    }, 120_000);
    it("writes three captions", async () => {
      const r = await generate({ task: "caption", input: { text: post.text, author: "Ada", handle: "ada", platform: "linkedin", tone: "professional", hashtags: true }, connector: c });
      expect(r.output.variants).toHaveLength(3);
    }, 120_000);
    it("writes alt text", async () => {
      const r = await generate({ task: "alt-text", input: { text: post.text, author: "Ada", handle: "ada", media: [], style: "light card on a blue gradient" }, connector: c });
      expect(r.output.alt.length).toBeGreaterThan(20);
    }, 120_000);
  });
}
