import { publicServerConnectors } from "@/lib/ai/server-connectors";

/** Lists .env connectors without their keys. */
export async function GET() {
  return Response.json({ connectors: publicServerConnectors(), defaultProvider: process.env.DEFAULT_AI_PROVIDER || null }, { headers: { "cache-control": "no-store" } });
}
