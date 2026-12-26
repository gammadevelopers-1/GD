import "server-only";

import { generatePassword } from "@/lib/portal/password";
import { createClientAuthUser, deleteAuthUser } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

async function addressBelongsToTeam(email: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  return Boolean(data);
}

export async function ensureClientAccount(
  email: string,
  fullName: string,
  ownerId: string,
  password = generatePassword(),
): Promise<
  { ok: true; id: string; isNew: boolean } | { ok: false; message: string }
> {
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("app_client_users")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (existing?.id) return { ok: true, id: String(existing.id), isNew: false };

  if (await addressBelongsToTeam(email)) {
    return {
      ok: false,
      message:
        "That address is a Gamma team account, so it cannot also be a client.",
    };
  }

  const { error: pendingError } = await supabase
    .from("app_client_registrations")
    .upsert(
      { email, full_name: fullName, created_by: ownerId },
      { onConflict: "email" },
    );

  if (pendingError)
    return { ok: false, message: "The account could not be prepared." };

  const created = await createClientAuthUser({
    email,
    fullName,
    password,
  });

  if (!created.ok) {
    await supabase.from("app_client_registrations").delete().eq("email", email);
    return {
      ok: false,
      message: created.message.toLowerCase().includes("already")
        ? "An account already exists for that address on another part of the platform."
        : created.message,
    };
  }

  const { data: account } = await supabase
    .from("app_client_users")
    .select("id")
    .eq("id", created.id)
    .maybeSingle();

  if (!account) {
    await deleteAuthUser(created.id);
    await supabase.from("app_client_registrations").delete().eq("email", email);
    return {
      ok: false,
      message: "That account was not created as a client account.",
    };
  }

  await supabase
    .from("app_client_users")
    .update({ full_name: fullName, created_by: ownerId })
    .eq("id", created.id);

  await supabase.from("app_client_registrations").delete().eq("email", email);

  return { ok: true, id: created.id, isNew: true };
}
