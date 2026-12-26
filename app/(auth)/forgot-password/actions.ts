"use server";

import { after } from "next/server";

import { withoutSpaces } from "@/lib/auth/spaces";
import { adminConfigured } from "@/lib/supabase/admin";
import { emailPasswordLink } from "@/lib/team/password-link";

export type ForgotState = { error?: string; sentTo?: string };

export async function askForLink(
  _state: ForgotState,
  formData: FormData,
): Promise<ForgotState> {
  const email = withoutSpaces(formData.get("email")).toLowerCase();
  if (!/^[^@]+@[^@]+\.[^@]+$/.test(email) || email.length > 254)
    return { error: "Enter your email." };
  if (!adminConfigured()) return { error: "This is not available yet." };

  // The answer is always the same, so nobody can test which emails have accounts.
  after(async () => {
    const result = await emailPasswordLink(email);
    if (!result.sent)
      console.error("[forgot password] no link sent:", result.message);
  });
  return { sentTo: email };
}
