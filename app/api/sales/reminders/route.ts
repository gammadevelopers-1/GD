import { NextResponse } from "next/server";

import { badRequest } from "@/lib/booking/http";
import { bookingOrigin } from "@/lib/booking/notify";
import { remindClients } from "@/lib/clients/meeting-sync";
import { checkWaiting } from "@/lib/contracts/signing";
import { cronAllowed } from "@/lib/notifications/cron";
import { pushNews } from "@/lib/notifications/push";
import {
  buildCallEmail,
  buildDigestEmail,
  buildHotEmail,
  mail,
  type Digest,
  type HotLead,
} from "@/lib/sales/email";
import { syncCalls } from "@/lib/sales/google";
import { mailTeam, tellSynced } from "@/lib/sales/notify";
import type { Call } from "@/lib/sales/types";
import { adminRpc } from "@/lib/supabase/admin";
import { dueReports, mailReports } from "@/lib/work/report-mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type HostCall = Call & { hostId: string | null };

type Due = {
  soon: HostCall[];
  // No result by the next morning, with who can fill it in.
  results: (Call & { to: string[] })[];
  hot: HotLead[];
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

  const { soon, results, hot, digest, timezone } = result.data as Due;
  // Contracts first, so their alerts go out with the rest.
  const contracts = await checkWaiting().catch((error) => {
    console.error("[contracts] waiting", error);
    return 0;
  });
  const clients = await remindClients(origin);
  const reports = await dueReports();
  const pushing = pushNews();
  const sent = await Promise.all([
    ...soon.map((call) =>
      mailTeam(call.id, buildCallEmail("soon", { call, origin, timezone })),
    ),
    ...results.map((call) =>
      mail(call.to, buildCallEmail("result", { call, origin, timezone })),
    ),
    ...hot.map((lead) => mail(lead.to, buildHotEmail(lead, origin, timezone))),
    ...digest.map((person) =>
      mail(person.email, buildDigestEmail(person, origin)),
    ),
  ]);

  const reported = await mailReports(reports, origin);

  return NextResponse.json({
    ok: true,
    calls: soon.length,
    results: results.length,
    hot: hot.length,
    digests: digest.length,
    clients,
    contracts,
    reports: reported,
    sent: sent.filter(Boolean).length,
    failed: sent.filter((done) => !done).length,
    pushed: await pushing,
    google,
  });
}
