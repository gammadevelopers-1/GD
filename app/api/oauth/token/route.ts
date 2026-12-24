import {
  ACCESS_SECONDS,
  CORS,
  REFRESH_SECONDS,
  SCOPE,
  hashSecret,
  json,
  newSecret,
  oauthError,
  pkceMatches,
} from "@/lib/mcp/oauth";
import { adminRpc } from "@/lib/supabase/admin";

// Swaps a sign-in code (or a refresh token) for tokens to the GD connector.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readForm(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return new Map(Object.entries(body).map(([key, value]) => [key, String(value ?? "")]));
  }
  const form = new URLSearchParams(await request.text());
  return new Map(form.entries());
}

function tokens(access: string, refresh: string, scope: string | null) {
  return json({
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_SECONDS,
    refresh_token: refresh,
    scope: scope || SCOPE,
  });
}

export async function POST(request: Request) {
  const form = await readForm(request);
  const grant = form.get("grant_type");
  const clientId = form.get("client_id") ?? "";
  if (!clientId) return oauthError("invalid_client", "client_id is missing.", 401);

  const access = newSecret();
  const refresh = newSecret();

  if (grant === "authorization_code") {
    const code = form.get("code") ?? "";
    const redirect = form.get("redirect_uri") ?? "";
    const verifier = form.get("code_verifier") ?? "";
    if (!code || !redirect || !verifier) {
      return oauthError("invalid_request", "code, redirect_uri and code_verifier are needed.");
    }
    const taken = await adminRpc("app_mcp_code_take", {
      code: hashSecret(code),
      client: clientId,
      redirect,
    });
    const row = (taken.ok && Array.isArray(taken.data) ? taken.data[0] : null) as {
      profile_id: string;
      code_challenge: string;
      resource: string | null;
      scope: string | null;
    } | null;
    if (!row || !pkceMatches(verifier, row.code_challenge)) {
      return oauthError("invalid_grant", "That sign-in code is wrong, used or too old.");
    }
    const made = await adminRpc("app_mcp_token_create", {
      person: row.profile_id,
      client: clientId,
      access: hashSecret(access),
      refresh: hashSecret(refresh),
      access_seconds: ACCESS_SECONDS,
      refresh_seconds: REFRESH_SECONDS,
      wanted_resource: row.resource,
      wanted_scope: row.scope,
    });
    if (!made.ok) return oauthError("invalid_grant", made.message);
    return tokens(access, refresh, row.scope);
  }

  if (grant === "refresh_token") {
    const old = form.get("refresh_token") ?? "";
    if (!old) return oauthError("invalid_request", "refresh_token is missing.");
    const swapped = await adminRpc("app_mcp_token_refresh", {
      old_refresh: hashSecret(old),
      client: clientId,
      access: hashSecret(access),
      refresh: hashSecret(refresh),
      access_seconds: ACCESS_SECONDS,
      refresh_seconds: REFRESH_SECONDS,
    });
    const row = (swapped.ok && Array.isArray(swapped.data) ? swapped.data[0] : null) as {
      scope: string | null;
    } | null;
    if (!row) return oauthError("invalid_grant", "Sign in to GD again.");
    return tokens(access, refresh, row.scope);
  }

  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
