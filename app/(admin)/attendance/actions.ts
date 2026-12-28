"use server";

import { revalidatePath } from "next/cache";
import { getMarkedOn, getPersonMonth } from "@/data/attendance";
import { requireTab, requireViewer } from "@/data/auth";
import { lateText, readMonth } from "@/lib/attendance/days";
import {
  type SimpleFormState,
  formError,
  formSuccess,
} from "@/lib/projects/form-state";
import { isUuid } from "@/lib/projects/validation";
import { createClient } from "@/lib/supabase/server";
import { todayDay } from "@/lib/work/tasks";

// One month of a person, for the dialog.
export async function loadPersonMonth(profileId: string, month: string) {
  await requireTab("employees");
  if (!isUuid(profileId)) return null;
  return getPersonMonth(profileId, readMonth(month, todayDay()));
}

export async function markToday(
  day: string,
  status: "present" | "off",
  note: string,
): Promise<SimpleFormState> {
  const viewer = await requireViewer();
  if (day !== todayDay())
    return formError("A new day has started. Refresh the page.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_mark_attendance", {
    new_status: status,
    why: String(note ?? "").slice(0, 200),
  });
  if (error)
    return formError(
      error.code === "P0001" ? error.message : "That could not be saved.",
    );
  revalidatePath("/attendance");
  if (status === "off") return formSuccess("Marked off.");
  const late = (await getMarkedOn(day)).get(viewer.id)?.lateBy ?? 0;
  return formSuccess(
    late ? `Marked present, ${lateText(late)} late.` : "Marked present.",
  );
}
