import { CORS, authorizationServer, json, siteOrigin } from "@/lib/mcp/oauth";

// How apps like Claude sign in to the GD connector (RFC 8414).

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return json(authorizationServer(siteOrigin(request)));
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
