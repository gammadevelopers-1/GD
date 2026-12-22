"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/supabase/config";
import { withoutSpaces } from "@/lib/auth/spaces";
import { SALES_HOME } from "@/lib/sales/stages";

export type LoginState = { error?: string };

export async function login(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  if (!hasSupabaseConfig()) {
    return { error: "Supabase has not been connected yet." };
  }

  const email = withoutSpaces(formData.get("email"));
  const password = withoutSpaces(formData.get("password"));
  const next = String(formData.get("next") ?? "");

  if (!email || !password) {
    return { error: "Enter both your email and password." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    return { error: "Those sign-in details were not accepted." };
  }

  const { data: profile } = await supabase
    .from("app_profiles")
    .select("id")
    .eq("id", data.user.id)
    .eq("is_active", true)
    .is("archived_at", null)
    .maybeSingle();

  if (!profile) {
    await supabase.auth.signOut();
    return {
      error:
        "This account is blocked or not active. Ask the Super Admin for access.",
    };
  }

  if (next.startsWith("/") && !next.startsWith("//")) redirect(next);
  const { data: access } = await supabase.rpc("app_sales_access");
  redirect(
    (access as { use?: boolean } | null)?.use ? SALES_HOME : "/dashboard",
  );
}

export async function logout() {
  if (hasSupabaseConfig()) {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  }

  redirect("/login");
}
