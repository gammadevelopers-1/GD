"use server";

import { after } from "next/server";

import { getLoginId, requireViewer } from "@/data/auth";
import { getNewsStamp } from "@/data/notifications";
import { createClient } from "@/lib/supabase/server";
import {
  isPushService,
  pushDeviceGone,
  pushRead,
  pushTest,
} from "@/lib/notifications/push";
import { isUuid } from "@/lib/projects/validation";

export async function markNotificationsRead(ids?: string[]) {
  const viewer = await requireViewer();
  const targets = ids?.filter(isUuid) ?? null;
  if (targets && !targets.length) return;

  const supabase = await createClient();
  await supabase.rpc("app_mark_notifications_read", { target_ids: targets });
  const login = await getLoginId();
  after(() => pushRead(viewer.id, login));
}

export async function newsStamp(): Promise<string | null> {
  return getNewsStamp(await requireViewer());
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

export async function savePushDevice(input: {
  endpoint?: string;
  keys?: Record<string, string>;
  savedBefore?: boolean;
}): Promise<"saved" | "gone" | "failed"> {
  const viewer = await requireViewer();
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
  await requireViewer();
  if (!isText(endpoint, 2000)) return;
  const supabase = await createClient();
  await supabase.rpc("app_push_remove", { endpoint });
}

export async function sendTestPush(endpoint: string) {
  const viewer = await requireViewer();
  return isText(endpoint, 2000) ? pushTest(viewer.id, endpoint) : "failed";
}
