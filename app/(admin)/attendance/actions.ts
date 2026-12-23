"use server";

import { revalidatePath } from "next/cache";
import { requireViewer } from "@/data/auth";
import {
  type SimpleFormState,
  formError,
  formSuccess,
} from "@/lib/projects/form-state";
import { createClient } from "@/lib/supabase/server";
import { todayDay } from "@/lib/work/tasks";

export async function markToday(
  day: string,
  status: "present" | "off",
  note: string,
): Promise<SimpleFormState> {
  await requireViewer();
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
  return formSuccess(status === "present" ? "Marked present." : "Marked off.");
}
