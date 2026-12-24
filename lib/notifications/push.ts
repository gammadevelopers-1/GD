import "server-only";

import { createECDH } from "node:crypto";
import { Agent } from "node:https";
import { sendNotification, WebPushError } from "web-push";

import { NEEDED_KINDS, type NotificationKind } from "@/lib/notifications/kinds";
import { adminRpc } from "@/lib/supabase/admin";

type Device = { id: string; endpoint: string; p256dh: string; auth: string };

type News = {
  id: string | null;
  kind: NotificationKind;
  title: string;
  body: string | null;
  href: string | null;
  tag?: string;
  at?: string;
  // Tags of everything still unread: the device takes the rest away.
  unread?: string[];
};

const CONTACT = "https://gammadevelopers.ai";
const HOUR = 60 * 60;
const agent = new Agent({ autoSelectFamilyAttemptTimeout: 4_000 });
const SERVICES = [
  "fcm.googleapis.com",
  "jmt17.google.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

export function isPushService(endpoint: string) {
  try {
    const { protocol, hostname, port } = new URL(endpoint);
    return (
      protocol === "https:" &&
      !port &&
      SERVICES.some(
        (service) => hostname === service || hostname.endsWith(`.${service}`),
      )
    );
  } catch {
    return false;
  }
}

function keys() {
  const privateKey = process.env.PUSH_PRIVATE_KEY?.trim();
  if (!privateKey) return null;
  try {
    const curve = createECDH("prime256v1");
    curve.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return { publicKey: curve.getPublicKey("base64url"), privateKey };
  } catch {
    console.error("[push] PUSH_PRIVATE_KEY is not a valid key");
    return null;
  }
}

export function pushKey() {
  return keys()?.publicKey ?? null;
}

type Letter = { payload: string; ttl: number; quiet?: boolean };

const letterOf = (news: News): Letter => ({
  payload: JSON.stringify({
    id: news.id,
    title:
      news.kind === "sales_step"
        ? `New action item: ${news.title}`
        : news.title,
    body: news.body?.slice(0, 600) ?? "",
    href: news.href,
    tag: news.tag,
    at: news.at,
    unread: news.unread,
  }),
  ttl: news.kind === "sales_meeting_soon" ? HOUR : 12 * HOUR,
});

async function send(
  device: Device,
  { payload, ttl, quiet }: Letter,
): Promise<"sent" | "gone"> {
  const pair = keys();
  if (!pair) throw new Error("PUSH_PRIVATE_KEY is not set");
  if (!isPushService(device.endpoint)) return "gone";
  try {
    await sendNotification(
      {
        endpoint: device.endpoint,
        keys: { p256dh: device.p256dh, auth: device.auth },
      },
      payload,
      {
        vapidDetails: { subject: CONTACT, ...pair },
        TTL: ttl,
        urgency: quiet ? "normal" : "high",
        ...(quiet ? { topic: "read" } : null),
        agent,
        timeout: 10_000,
      },
    );
    return "sent";
  } catch (error) {
    if (error instanceof WebPushError && [404, 410].includes(error.statusCode))
      return "gone";
    throw error;
  }
}

async function sendAll(list: { device: Device; news: News }[]) {
  const results = await Promise.all(
    list.map(async ({ device, news }) => {
      try {
        const letter = letterOf(news);
        return await send(device, letter).catch(() => send(device, letter));
      } catch (error) {
        console.error(
          "[push]",
          error instanceof WebPushError
            ? `${error.statusCode} ${error.body.slice(0, 200)}`
            : error,
        );
        return "failed" as const;
      }
    }),
  );
  const gone = list
    .filter((_, index) => results[index] === "gone")
    .map(({ device }) => device.id);
  if (gone.length) await adminRpc("app_push_drop", { targets: gone });
  const missed = list.flatMap(({ device, news }, index) =>
    results[index] === "failed" && news.id
      ? [{ news: news.id, device: device.id }]
      : [],
  );
  if (missed.length) await adminRpc("app_push_retry", { missed });
  return {
    sent: results.filter((result) => result === "sent").length,
    failed: results.filter((result) => result === "failed").length,
  };
}

export async function pushNews() {
  if (!keys()) return { sent: 0, failed: 0 };
  const claimed = await adminRpc("app_push_claim", { kinds: NEEDED_KINDS });
  if (!claimed.ok) {
    console.error("[push] claim", claimed.message);
    return { sent: 0, failed: 0 };
  }
  const ready = claimed.data as (News & { devices: Device[] })[];
  return sendAll(
    ready.flatMap(({ devices, ...news }) =>
      devices.map((device) => ({ device, news })),
    ),
  );
}

// Read here, so take it off this person's other phones and computers.
export async function pushRead(profileId: string, login: string | null) {
  if (!keys()) return;
  const claimed = await adminRpc("app_push_quiet", {
    target: profileId,
    login,
  });
  if (!claimed.ok) {
    console.error("[push] quiet", claimed.message);
    return;
  }
  const { devices, unread, at } = claimed.data as {
    devices: Device[];
    unread: string[];
    at: string;
  };
  const payload = JSON.stringify({ quiet: true, unread, at });
  const results = await Promise.all(
    devices.map((device) =>
      send(device, { payload, ttl: 12 * HOUR, quiet: true }).catch(
        () => "failed" as const,
      ),
    ),
  );
  const gone = devices.filter((_, index) => results[index] === "gone");
  if (gone.length)
    await adminRpc("app_push_drop", { targets: gone.map(({ id }) => id) });
}

async function findDevice(profileId: string, endpoint: string) {
  const found = await adminRpc("app_push_devices_of", { target: profileId });
  if (!found.ok) return null;
  return (
    (found.data as Device[]).find((item) => item.endpoint === endpoint) ??
    ("gone" as const)
  );
}

export async function pushDeviceGone(profileId: string, endpoint: string) {
  return (await findDevice(profileId, endpoint)) === "gone";
}

export async function pushTest(
  profileId: string,
  endpoint: string,
): Promise<"sent" | "gone" | "failed"> {
  const device = await findDevice(profileId, endpoint);
  if (!device) return "failed";
  if (device === "gone") return "gone";
  const { sent, failed } = await sendAll([
    {
      device,
      news: {
        id: null,
        kind: "sales_follow_up",
        title: "Notifications work",
        body: "Tasks, chats and meetings will show up like this.",
        href: "/sales",
      },
    },
  ]);
  if (sent) return "sent";
  return failed ? "failed" : "gone";
}
