import { listModels } from "@/lib/ai/providers";
import { aiErrorResponse, connectorRef, resolveConnector } from "@/lib/server/ai-relay";

export async function POST(req: Request) {
  try {
    const c = resolveConnector(connectorRef.parse(await req.json()));
    return Response.json({ models: await listModels(c) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
