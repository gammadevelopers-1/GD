import { NextResponse } from "next/server";

import { badRequest } from "@/lib/booking/http";
import { bookingOrigin } from "@/lib/booking/notify";
import { cronAllowed } from "@/lib/notifications/cron";
import {
  buildCallEmail,
  buildDigestEmail,
  mail,
  mailPerson,
  type Digest,
} from "@/lib/sales/email";
import { syncCalls } from "@/lib/sales/google";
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
  const google = await syncCalls(origin);
  const result = await adminRpc("app_sales_reminders", {});
  if (!result.ok) {
    console.error("[sales] reminders", result.message);
    return badRequest("The reminders could not be read.", {}, 503);
  }

  const { soon, notes, digest, timezone } = result.data as Due;
  const sent = await Promise.all([
    ...soon.map((call) =>
      mailPerson(
        call.hostId,
        buildCallEmail("soon", { call, origin, timezone }),
      ),
    ),
    ...notes.map((call) =>
      mailPerson(
        call.hostId,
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
    google,
  });
}
