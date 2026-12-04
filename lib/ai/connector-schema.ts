import { z } from "zod";

export const connectorSchema = z.object({
  id: z.string().min(1).max(80),
  provider: z.enum(["anthropic", "openai", "google", "openrouter", "mistral", "groq", "openai-compatible"]),
  baseUrl: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  model: z.string().min(1).max(200),
  apiKey: z.string().max(500).optional(),
  headers: z.record(z.string(), z.string().max(2000)).optional(),
  capabilities: z.object({ vision: z.boolean(), json: z.boolean() }).default({ vision: false, json: true }),
  transcriptionModel: z.string().max(200).optional(),
  callFrom: z.enum(["auto", "browser", "relay"]).optional(),
  origin: z.enum(["browser", "server"]).optional(),
});
