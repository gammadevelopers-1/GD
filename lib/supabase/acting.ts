import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";

// Work done for someone who is not in the browser (the GD connector for
// Claude) runs inside actAs(): createClient() then hands back that person's
// client instead of reading cookies, so every data function and server
// action works for them unchanged, with the same rules.

const acting = new AsyncLocalStorage<SupabaseClient>();

export function actingClient() {
  return acting.getStore() ?? null;
}

export function actAs<T>(client: SupabaseClient, work: () => Promise<T>) {
  return acting.run(client, work);
}
