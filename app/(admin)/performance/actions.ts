"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { getLoginId, requireAccounts, requireViewer } from "@/data/auth";
import { pushRead } from "@/lib/notifications/push";
import {
  type SimpleFormState,
  formError,
  formSuccess,
} from "@/lib/projects/form-state";
import { createClient } from "@/lib/supabase/server";
import type { ReportTime } from "@/lib/work/report-week";

export async function seeReport(week: string) {
  const viewer = await requireViewer();
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(week)) return;
  const supabase = await createClient();
  await supabase.rpc("app_weekly_report_seen", { target: week });
  const login = await getLoginId();
  after(() => pushRead(viewer.id, login));
}

export async function saveReportTime({
  day,
  time,
}: ReportTime): Promise<SimpleFormState> {
  await requireAccounts();
  if (!Number.isInteger(day) || day < 1 || day > 7)
    return formError("Choose a day.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    return formError("Choose a time.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_report_time_save", {
    new_day: day,
    new_time: time,
  });
  if (error) return formError("That could not be saved.");
  revalidatePath("/settings");
  revalidatePath("/performance");
  return formSuccess("Saved.");
}
