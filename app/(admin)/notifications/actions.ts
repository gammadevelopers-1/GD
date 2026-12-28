"use server";

import { after } from "next/server";

import { getLoginId } from "@/data/auth";
import { getNewsStamp } from "@/data/notifications";
import { requireChatter } from "@/data/team-chat";
import { createClient } from "@/lib/supabase/server";
import {
  isPushService,
  pushDeviceGone,
  pushRead,
  pushTest,
} from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";

export async function markNotificationsRead(ids?: string[]) {
  const viewer = await requireChatter();
  const targets = ids?.filter(isUuid) ?? null;
  if (targets && !targets.length) return;

  const supabase = await createClient();
  await supabase.rpc("app_mark_notifications_read", { target_ids: targets });
  const login = await getLoginId();
  after(() => pushRead(viewer.id, login));
}

// Opening a page also reads the alerts that point to it. Gives back how many.
export async function markPageRead(path: string): Promise<number> {
  const viewer = await requireChatter();
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_notifications")
    .select("id")
    .eq("profile_id", viewer.id)
    .eq("href", String(path))
    .is("read_at", null);
  if (!data?.length) return 0;
  await markNotificationsRead(data.map((row) => String(row.id)));
  return data.length;
}

export async function newsStamp(): Promise<string | null> {
  return getNewsStamp(await requireChatter());
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

export async function savePushDevice(input: {
  endpoint?: string;
  keys?: Record<string, string>;
  savedBefore?: boolean;
}): Promise<"saved" | "gone" | "failed"> {
  const viewer = await requireChatter();
  const { endpoint, keys } = input ?? {};
  if (!isText(endpoint, 2000) || !isPushService(endpoint)) return "failed";
  if (!isText(keys?.p256dh, 200) || !isText(keys?.auth, 100)) return "failed";
  if (input.savedBefore && (await pushDeviceGone(viewer.id, endpoint)))
    return "gone";

  const supabase = await createClient();
  const { error } = await supabase.rpc("app_push_save", {
    endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
  });
  if (error) console.error("[push] save", error.message);
  return error ? "failed" : "saved";
}

export async function removePushDevice(endpoint: string) {
  await requireChatter();
  if (!isText(endpoint, 2000)) return;
  const supabase = await createClient();
  await supabase.rpc("app_push_remove", { endpoint });
}

export async function sendTestPush(endpoint: string) {
  const viewer = await requireChatter();
  return isText(endpoint, 2000) ? pushTest(viewer.id, endpoint) : "failed";
}
