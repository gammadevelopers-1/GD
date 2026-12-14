import "server-only";

import { timingSafeEqual } from "node:crypto";

export function cronAllowed(request: Request) {
  const expected = process.env.NOTIFICATIONS_CRON_SECRET?.trim();
  const given = request.headers.get("x-notification-secret");
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
