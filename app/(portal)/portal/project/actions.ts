"use server";

import { revalidatePath } from "next/cache";

import { getClientViewer, requireClientViewer } from "@/data/portal";
import { isTimezone } from "@/lib/booking/schedule";
import { saveAvatar } from "@/lib/files/avatar";
import {
  formError,
  formSuccess,
  type SimpleFormState,
} from "@/lib/projects/form-state";
import { createClient } from "@/lib/supabase/server";

// So meeting times and reminders fit the client's day.
export async function saveTimezone(zone: string): Promise<boolean> {
  if (!isTimezone(zone) || !(await getClientViewer())) return false;
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_client_zone", { zone });
  return !error;
}

export async function saveClientName(name: string): Promise<SimpleFormState> {
  await requireClientViewer();
  const clean = String(name ?? "").trim();
  if (!clean) return formError("Write your name.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_client_profile_save", {
    new_name: clean,
  });
  if (error)
    return formError(
      error.code === "P0001"
        ? error.message
        : "Your name was not saved. Try again.",
    );
  revalidatePath("/portal", "layout");
  return formSuccess("Name saved");
}

export async function saveClientPhoto(
  _state: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  const viewer = await requireClientViewer();
  const supabase = await createClient();
  const problem = await saveAvatar(
    supabase,
    viewer.id,
    formData.get("avatar"),
    (path) =>
      supabase.rpc("app_client_profile_save", {
        new_name: viewer.fullName,
        new_avatar_path: path,
      }),
  );
  if (problem) return formError(problem);
  revalidatePath("/portal", "layout");
  return formSuccess("Picture updated");
}
