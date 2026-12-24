import "server-only";

import { headers } from "next/headers";
import { findClient, mcpUrl, redirectMatches, type McpClient } from "@/lib/mcp/oauth";

// Checks a sign-in request from an app (the page and the Allow button both
// use it). Problems with the app or its return address are shown on the
// page, never sent back to an address that may not be the app's.

export type AuthorizeParams = {
  response_type?: string;
  client_id?: string;
  redirect_uri?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  state?: string;
  scope?: string;
  resource?: string;
};

export type Checked =
  | { ok: true; client: McpClient; params: Required<Pick<AuthorizeParams, "redirect_uri" | "code_challenge">> & AuthorizeParams }
  | { ok: false; show: string }
  | { ok: false; back: string };

export async function pageOrigin() {
  const list = await headers();
  const host = list.get("x-forwarded-host")?.split(",")[0]?.trim() || list.get("host") || "";
  const proto =
    list.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}`;
}

export function backTo(redirect: string, values: Record<string, string | undefined>) {
  const url = new URL(redirect);
  for (const [key, value] of Object.entries(values)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

export async function checkAuthorize(params: AuthorizeParams): Promise<Checked> {
  const client = await findClient(String(params.client_id ?? ""));
  if (!client) return { ok: false, show: "This app is not known to GD." };
  const redirect = String(params.redirect_uri ?? "");
  if (!redirectMatches(client.redirectUris, redirect)) {
    return { ok: false, show: "This app asked to return to an address it did not register." };
  }
  const state = params.state;
  if (params.response_type !== "code") {
    return { ok: false, back: backTo(redirect, { error: "unsupported_response_type", state }) };
  }
  if (!params.code_challenge || params.code_challenge_method !== "S256") {
    return {
      ok: false,
      back: backTo(redirect, {
        error: "invalid_request",
        error_description: "PKCE with S256 is required.",
        state,
      }),
    };
  }
  if (params.resource && params.resource.replace(/\/$/, "") !== mcpUrl(await pageOrigin())) {
    return { ok: false, back: backTo(redirect, { error: "invalid_target", state }) };
  }
  return {
    ok: true,
    client,
    params: { ...params, redirect_uri: redirect, code_challenge: params.code_challenge },
  };
}
