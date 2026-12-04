import { testConnector } from "@/lib/ai/generate";
import { aiErrorResponse, connectorRef, resolveConnector } from "@/lib/server/ai-relay";

export async function POST(req: Request) {
  try {
    const c = resolveConnector(connectorRef.parse(await req.json()));
    return Response.json(await testConnector(c), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
