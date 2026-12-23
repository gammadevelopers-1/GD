import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getSupabaseConfig } from "@/lib/supabase/config";

export async function isPassword(email: string, password: string) {
  const { url, publishableKey } = getSupabaseConfig();
  const plain = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await plain.auth.signInWithPassword({ email, password });
  if (error) return false;
  await plain.auth.signOut({ scope: "local" });
  return true;
}
