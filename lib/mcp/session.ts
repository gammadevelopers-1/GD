import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { adminRpc } from "@/lib/supabase/admin";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { seal, unseal } from "@/lib/mcp/oauth";

// Each connection acts through a real Supabase session of the person who
// allowed it, so the database rules see them exactly as on the screens.
// The session is kept (encrypted) on the connection and refreshed when it
// runs out; if that fails, a new one is made with a one-time sign-in link
// that is used straight away and never sent anywhere.

type Session = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  expires_in?: number;
  token_type?: string;
  user?: { id: string; email?: string };
};

const AGENT = "Claude (GD connector)";

function toSession(value: unknown): Session | null {
  const data = value as Partial<Session> | null;
  if (!data?.access_token || !data.refresh_token) return null;
  const expiresAt =
    data.expires_at ?? Math.floor(Date.now() / 1000) + Number(data.expires_in ?? 3600);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: expiresAt,
    expires_in: Math.max(0, expiresAt - Math.floor(Date.now() / 1000)),
    token_type: "bearer",
    user: data.user ? { id: data.user.id, email: data.user.email } : undefined,
  };
}

async function authCall(path: string, body: unknown) {
  const { url, publishableKey } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1${path}`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "Content-Type": "application/json",
      "User-Agent": AGENT,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return response.ok ? response.json().catch(() => null) : null;
}

async function refreshed(session: Session) {
  return toSession(
    await authCall("/token?grant_type=refresh_token", {
      refresh_token: session.refresh_token,
    }),
  );
}

async function signedIn(email: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return null;
  const link = await fetch(`${url}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ type: "magiclink", email }),
    cache: "no-store",
  })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);
  const token = link?.hashed_token ?? link?.properties?.hashed_token;
  if (!token) return null;
  return toSession(await authCall("/verify", { type: "magiclink", token_hash: token }));
}

export async function sessionFor(connection: {
  id: string;
  email: string;
  session_box: string | null;
}): Promise<Session | null> {
  const kept = unseal<Session>(connection.session_box);
  const now = Math.floor(Date.now() / 1000);
  if (kept && kept.expires_at - now > 120) return kept;

  const fresh = (kept && (await refreshed(kept))) || (await signedIn(connection.email));
  if (!fresh) return null;
  await adminRpc("app_mcp_token_keep_session", {
    token: connection.id,
    box: seal(fresh),
  });
  return fresh;
}

// A Supabase client signed in as the person, without cookies.
export function clientFor(session: Session): SupabaseClient {
  const { url, publishableKey } = getSupabaseConfig();
  const storageKey = "gd-mcp-session";
  const stored = JSON.stringify(session);
  return createClient(url, publishableKey, {
    auth: {
      storageKey,
      storage: {
        getItem: (key) => (key === storageKey ? stored : null),
        setItem: () => {},
        removeItem: () => {},
      },
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { headers: { "user-agent": AGENT } },
  });
}
