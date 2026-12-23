import { NextResponse } from "next/server";

import { badRequest } from "@/lib/booking/http";
import { bookingOrigin } from "@/lib/booking/notify";
import { cronAllowed } from "@/lib/notifications/cron";
import { pushNews } from "@/lib/notifications/push";
import {
  buildCallEmail,
  buildDigestEmail,
  mail,
  type Digest,
} from "@/lib/sales/email";
import { syncCalls } from "@/lib/sales/google";
import { mailTeam, tellSynced } from "@/lib/sales/notify";
import type { Call } from "@/lib/sales/types";
import { adminRpc } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type HostCall = Call & { hostId: string | null };

type Due = {
  soon: HostCall[];
  notes: HostCall[];
  digest: Digest[];
  timezone: string;
};

export async function POST(request: Request) {
  if (!cronAllowed(request)) return badRequest("Not authorised.", {}, 401);

  const origin = await bookingOrigin();
  const google = await syncCalls(origin, tellSynced(origin));
  const result = await adminRpc("app_sales_reminders", {});
  if (!result.ok) {
    console.error("[sales] reminders", result.message);
    return badRequest("The reminders could not be read.", {}, 503);
  }

  const { soon, notes, digest, timezone } = result.data as Due;
  const pushing = pushNews();
  const sent = await Promise.all([
    ...soon.map((call) =>
      mailTeam(call.id, buildCallEmail("soon", { call, origin, timezone })),
    ),
    ...notes.map((call) =>
      mailTeam(
        call.id,
        buildCallEmail("notes_due", { call, origin, timezone }),
      ),
    ),
    ...digest.map((person) =>
      mail(person.email, buildDigestEmail(person, origin)),
    ),
  ]);

  return NextResponse.json({
    ok: true,
    calls: soon.length,
    notes: notes.length,
    digests: digest.length,
    sent: sent.filter(Boolean).length,
    failed: sent.filter((done) => !done).length,
    pushed: await pushing,
    google,
  });
}
