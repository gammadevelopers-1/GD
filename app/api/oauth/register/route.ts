import { CORS, goodRedirect, json, newSecret, oauthError } from "@/lib/mcp/oauth";
import { adminRpc } from "@/lib/supabase/admin";

// Apps that connect to GD can register themselves here (RFC 7591), the way
// Claude Code does. Registering gives no access: the person still signs in
// to GD and allows the app.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return oauthError("invalid_client_metadata", "Send the app's details as JSON.");
  }

  const redirects = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!redirects.length || redirects.length > 10 || !redirects.every(goodRedirect)) {
    return oauthError(
      "invalid_redirect_uri",
      "redirect_uris must be 1 to 10 https addresses (or http on localhost).",
    );
  }
  const method = String(body.token_endpoint_auth_method ?? "none");
  if (method !== "none") {
    return oauthError("invalid_client_metadata", "Only public apps (token_endpoint_auth_method none) are supported.");
  }

  const id = `gd_${newSecret()}`;
  const name = typeof body.client_name === "string" ? body.client_name.slice(0, 200) : "";
  const saved = await adminRpc("app_mcp_client_save", {
    client: id,
    client_name: name,
    redirects,
    client_kind: "registered",
  });
  if (!saved.ok) return oauthError("temporarily_unavailable", saved.message, 503);

  return json(
    {
      client_id: id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: redirects,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201,
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
