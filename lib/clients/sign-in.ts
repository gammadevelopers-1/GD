import "server-only";

import { headers } from "next/headers";

import { hashIp } from "@/lib/audit/rate-limit";
import { adminConfigured, adminRpc } from "@/lib/supabase/admin";

async function ipKey() {
  const forwarded = (await headers()).get("x-forwarded-for");
  return hashIp(forwarded?.split(",")[0]?.trim() || "unknown");
}

// Seconds a client has to wait after too many wrong tries. null when it cannot be checked.
export async function signInWait(email: string): Promise<number | null> {
  if (!adminConfigured()) return null;
  const gate = await adminRpc("app_client_signin_gate", {
    email_key: email,
    ip_key: await ipKey(),
  });
  return gate.ok ? Number(gate.data ?? 0) : null;
}

export async function recordSignIn(email: string, succeeded: boolean) {
  if (!adminConfigured()) return;
  await adminRpc("app_client_signin_record", {
    email_key: email,
    ip_key: await ipKey(),
    succeeded,
  });
}

export function waitMessage(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}
