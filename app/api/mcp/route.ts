import { answer, needsData } from "@/lib/mcp/server";
import {
  CORS,
  hashSecret,
  json,
  resourceMetadataUrl,
  siteOrigin,
} from "@/lib/mcp/oauth";
import { clientFor, sessionFor } from "@/lib/mcp/session";
import { actAs } from "@/lib/supabase/acting";
import { adminRpc } from "@/lib/supabase/admin";

// The GD connector for Claude (MCP over HTTP). Claude sends a bearer token
// from /api/oauth/token; each call acts as the person who allowed it.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Connection = {
  id: string;
  profile_id: string;
  email: string;
  session_box: string | null;
};

function signInFirst(origin: string, problem?: string) {
  const challenge = [
    `Bearer resource_metadata="${resourceMetadataUrl(origin)}"`,
    ...(problem ? [`error="${problem}"`] : []),
  ].join(", ");
  return json({ error: problem ?? "unauthorized" }, 401, { "WWW-Authenticate": challenge });
}

export async function POST(request: Request) {
  const origin = siteOrigin(request);
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return signInFirst(origin);

  const checked = await adminRpc("app_mcp_token_check", { access: hashSecret(token) });
  const connection = (checked.ok && Array.isArray(checked.data) ? checked.data[0] : null) as
    | Connection
    | null;
  if (!connection) return signInFirst(origin, "invalid_token");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as Parameters<typeof answer>[0][];
  const context = { origin };

  let replies;
  if (needsData(messages)) {
    const session = await sessionFor(connection);
    if (!session) {
      return json(
        { jsonrpc: "2.0", id: null, error: { code: -32603, message: "GD could not sign you in. Try again." } },
        500,
      );
    }
    replies = await actAs(clientFor(session), () =>
      Promise.all(messages.map((message) => answer(message, context))),
    );
  } else {
    replies = await Promise.all(messages.map((message) => answer(message, context)));
  }

  const out = replies.filter(Boolean);
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? out : out[0]);
}

// No server-to-client stream: everything comes back on the POST.
export function GET() {
  return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
