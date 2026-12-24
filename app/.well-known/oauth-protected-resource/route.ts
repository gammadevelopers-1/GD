import { CORS, json, protectedResource, siteOrigin } from "@/lib/mcp/oauth";

// Where the GD connector (/api/mcp) says to sign in (RFC 9728).

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return json(protectedResource(siteOrigin(request)));
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
