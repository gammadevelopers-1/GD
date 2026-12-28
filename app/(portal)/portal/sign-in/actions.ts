"use server";

import { redirect } from "next/navigation";
import { recordSignIn, signInWait, waitMessage } from "@/lib/clients/sign-in";
import { createClient } from "@/lib/supabase/server";
import { adminConfigured } from "@/lib/supabase/admin";
import { hasSupabaseConfig } from "@/lib/supabase/config";
import { withoutSpaces } from "@/lib/auth/spaces";
import { clientHome } from "@/lib/clients/pages";

export type PortalAuthState = { error?: string };

export async function signIn(
  next: string,
  _state: PortalAuthState,
  formData: FormData,
): Promise<PortalAuthState> {
  if (!hasSupabaseConfig() || !adminConfigured()) {
    return { error: "Sign-in is not available yet." };
  }

  const email = withoutSpaces(formData.get("email")).toLowerCase();
  const password = withoutSpaces(formData.get("password"));

  if (!email || !password) {
    return { error: "Enter your email and password." };
  }

  const supabase = await createClient();
  const wait = await signInWait(email);
  if (wait === null) return { error: "Sign-in is not available yet." };
  if (wait > 0) return { error: waitMessage(wait) };

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    await recordSignIn(email, false);
    return { error: "That email and password were not accepted." };
  }

  const { data: account } = await supabase
    .from("app_client_users")
    .select("id")
    .eq("id", data.user.id)
    .is("archived_at", null)
    .maybeSingle();

  if (!account) {
    await supabase.auth.signOut();
    await recordSignIn(email, false);
    return { error: "That email and password were not accepted." };
  }

  await recordSignIn(email, true);
  await supabase.rpc("app_client_signed_in");

  redirect(clientHome(next));
}

export async function signOutClient() {
  if (hasSupabaseConfig()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/portal/sign-in");
}
