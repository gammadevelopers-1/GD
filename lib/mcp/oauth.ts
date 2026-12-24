import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { adminRpc } from "@/lib/supabase/admin";

// OAuth for the GD connector: the bits shared by the sign-in page, the
// token address and /api/mcp. Codes and tokens are random, and only their
// hashes are stored.

export const ACCESS_SECONDS = 60 * 60;
export const REFRESH_SECONDS = 90 * 24 * 60 * 60;
export const SCOPE = "tasks";

export function siteOrigin(request: Request) {
  const url = new URL(request.url);
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || url.host;
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function mcpUrl(origin: string) {
  return `${origin}/api/mcp`;
}

export function resourceMetadataUrl(origin: string) {
  return `${origin}/.well-known/oauth-protected-resource/api/mcp`;
}

export function protectedResource(origin: string) {
  return {
    resource: mcpUrl(origin),
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "GD dashboard",
  };
}

export function authorizationServer(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
    client_id_metadata_document_supported: true,
  };
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

export function json(body: unknown, status = 200, extra: HeadersInit = {}) {
  return Response.json(body, {
    status,
    headers: { ...CORS, "Cache-Control": "no-store", ...extra },
  });
}

export function oauthError(error: string, description: string, status = 400) {
  return json({ error, error_description: description }, status);
}

export function newSecret() {
  return randomBytes(32).toString("base64url");
}

export function hashSecret(value: string) {
  return createHash("sha256").update(value).digest("base64url");
}

export function pkceMatches(verifier: string, challenge: string) {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return createHash("sha256").update(verifier).digest("base64url") === challenge;
}

// ---- Apps that connect ----

export type McpClient = {
  id: string;
  name: string;
  redirectUris: string[];
};

// Claude names itself by the address of its own details page. Only pages on
// these sites are fetched, so this server is never sent to fetch elsewhere.
const METADATA_HOSTS = [/(^|\.)claude\.ai$/, /(^|\.)claude\.com$/, /(^|\.)anthropic\.com$/];

function isMetadataId(id: string) {
  try {
    const url = new URL(id);
    return (
      url.protocol === "https:" &&
      url.pathname !== "/" &&
      METADATA_HOSTS.some((host) => host.test(url.hostname))
    );
  } catch {
    return false;
  }
}

export function goodRedirect(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000) return false;
  try {
    const url = new URL(value);
    if (url.hash) return false;
    if (url.protocol === "https:") return true;
    // Apps on the person's own computer, like Claude Code.
    return url.protocol === "http:" && LOOPBACK.includes(url.hostname);
  } catch {
    return false;
  }
}

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

export function isLoopback(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && LOOPBACK.includes(url.hostname);
  } catch {
    return false;
  }
}

// Exact match, except that apps on the person's own computer (Claude Code)
// come back on a port that changes every time, so for them the port is not
// compared (RFC 8252 7.3).
export function redirectMatches(registered: string[], requested: string) {
  if (registered.includes(requested)) return true;
  if (!isLoopback(requested)) return false;
  const want = new URL(requested);
  return registered.some((item) => {
    if (!isLoopback(item)) return false;
    const have = new URL(item);
    return (
      have.hostname === want.hostname &&
      have.pathname === want.pathname &&
      have.search === want.search
    );
  });
}

async function fetchMetadataClient(id: string): Promise<McpClient | null> {
  try {
    const response = await fetch(id, {
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (text.length > 20000) return null;
    const doc = JSON.parse(text) as Record<string, unknown>;
    if (doc.client_id !== id) return null;
    const redirects = Array.isArray(doc.redirect_uris)
      ? doc.redirect_uris.filter(goodRedirect).slice(0, 10)
      : [];
    if (!redirects.length) return null;
    const client = {
      id,
      name: typeof doc.client_name === "string" ? doc.client_name.slice(0, 200) : "Claude",
      redirectUris: redirects,
    };
    await adminRpc("app_mcp_client_save", {
      client: id,
      client_name: client.name,
      redirects,
      client_kind: "metadata",
    });
    return client;
  } catch {
    return null;
  }
}

// The app behind a client_id: one that registered itself, or Claude by the
// address of its details page.
export async function findClient(id: string): Promise<McpClient | null> {
  if (!id || id.length > 500) return null;
  if (isMetadataId(id)) return fetchMetadataClient(id);
  const result = await adminRpc("app_mcp_client", { client: id });
  if (!result.ok || !Array.isArray(result.data) || !result.data.length) return null;
  const row = result.data[0] as { id: string; name: string; redirect_uris: string[] };
  return { id: row.id, name: row.name, redirectUris: row.redirect_uris };
}

// ---- The Supabase session a connection acts with, kept encrypted ----

function boxKey() {
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set.");
  return createHash("sha256").update(`gd-mcp-session:${secret}`).digest();
}

export function seal(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", boxKey(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64url")).join(".");
}

export function unseal<T>(box: string | null | undefined): T | null {
  if (!box) return null;
  try {
    const [iv, tag, body] = box.split(".").map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", boxKey(), iv);
    decipher.setAuthTag(tag);
    const text = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
