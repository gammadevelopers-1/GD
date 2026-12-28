"use server";

import { redirect } from "next/navigation";
import { recordSignIn, signInWait, waitMessage } from "@/lib/clients/sign-in";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/supabase/config";
import { withoutSpaces } from "@/lib/auth/spaces";

export type LoginState = { error?: string };

export async function login(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  if (!hasSupabaseConfig()) {
    return { error: "Supabase has not been connected yet." };
  }

  const email = withoutSpaces(formData.get("email")).toLowerCase();
  const password = withoutSpaces(formData.get("password"));
  const next = String(formData.get("next") ?? "");

  if (!email || !password) {
    return { error: "Enter both your email and password." };
  }

  const supabase = await createClient();
  const [wait, { data, error }] = await Promise.all([
    signInWait(email),
    supabase.auth.signInWithPassword({ email, password }),
  ]);

  if (error || !data.user) {
    await recordSignIn(email, false);
    return {
      error: wait
        ? waitMessage(wait)
        : "Those sign-in details were not accepted.",
    };
  }

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("id")
    .eq("id", data.user.id)
    .eq("is_active", true)
    .is("archived_at", null)
    .maybeSingle();

  if (!profile) {
    const { data: client } = await supabase
      .from("app_client_users")
      .select("id")
      .eq("id", data.user.id)
      .is("archived_at", null)
      .maybeSingle();
    if (client && wait === 0) {
      await recordSignIn(email, true);
      await supabase.rpc("app_client_signed_in");
      redirect("/portal");
    }
    await supabase.auth.signOut({ scope: "local" });
    if (client)
      return {
        error: wait ? waitMessage(wait) : "Sign-in is not available yet.",
      };
    return {
      error: "This account is not active. Ask the Super Admin for access.",
    };
  }

  // Everyone starts on the dashboard. Only connecting an app goes on from here.
  if (next.startsWith("/oauth/authorize?")) redirect(next);
  redirect("/dashboard");
}

export async function logout() {
  if (hasSupabaseConfig()) {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  }

  redirect("/login");
}
