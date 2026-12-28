"use server";

import { getClientViewer } from "@/data/portal";
import { isTimezone } from "@/lib/booking/schedule";
import { createClient } from "@/lib/supabase/server";

// So meeting times and reminders fit the client's day.
export async function saveTimezone(zone: string): Promise<boolean> {
  if (!isTimezone(zone) || !(await getClientViewer())) return false;
  const supabase = await createClient();
  const { error } = await supabase.rpc("app_client_zone", { zone });
  return !error;
}
