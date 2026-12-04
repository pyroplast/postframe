import { openApiSpec } from "@/lib/api/openapi";

export function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return Response.json(openApiSpec(origin), { headers: { "access-control-allow-origin": "*" } });
}
