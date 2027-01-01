import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import { hashIp } from "@/lib/audit/rate-limit";
import { CV_MAX, CV_MAX_LABEL } from "@/lib/hiring/fields";
import { CV_BUCKET, CV_INCOMING, clientIp } from "@/lib/hiring/server";
import { isUuid } from "@/lib/projects/validation";
import { adminConfigured, adminRpc, signUploadPath } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error, field: "cv" }, { status });
}

// Step one of sending a CV: a one-time link the browser uploads the file to,
// straight into storage, so CVs up to 30 MB get past the host's request cap.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    campaign?: unknown;
    size?: unknown;
  } | null;
  const campaignId = String(body?.campaign ?? "");
  const size = Number(body?.size ?? 0);
  if (!isUuid(campaignId))
    return fail("This role is no longer on the site.", 404);
  if (!Number.isFinite(size) || size <= 0) return fail("Attach your CV.", 400);
  if (size > CV_MAX) return fail(`Your CV can be up to ${CV_MAX_LABEL}.`, 413);
  if (!adminConfigured())
    return fail("The upload could not start. Try again in a minute.", 503);

  const verdict = await adminRpc("app_hiring_upload_start", {
    campaign: campaignId,
    ip: hashIp(clientIp(req)),
  });
  if (!verdict.ok)
    return fail("The upload could not start. Try again in a minute.", 502);
  if (verdict.data === "closed")
    return fail("This role is closed now, so it takes no new applications.", 409);
  if (verdict.data === "busy")
    return fail(
      "Too many uploads came from your network just now. Try again in an hour.",
      429,
    );

  const path = `${CV_INCOMING}/${randomUUID()}`;
  const url = await signUploadPath(CV_BUCKET, path);
  if (!url)
    return fail("The upload could not start. Try again in a minute.", 502);
  return NextResponse.json({ ok: true, path, url });
}
