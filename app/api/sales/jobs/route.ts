import { NextResponse } from "next/server";

import { getSalesAccess } from "@/data/sales";
import { badRequest } from "@/lib/booking/http";
import { cronAllowed } from "@/lib/notifications/cron";
import { pullJobs } from "@/lib/sales/job-pull";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const timer = cronAllowed(request);
  if (!timer && !(await getSalesAccess()).write)
    return badRequest("You do not have access to Sales.", {}, 401);

  try {
    return NextResponse.json({ ok: true, ...(await pullJobs(!timer)) });
  } catch (error) {
    console.error("[sales] jobs", error);
    return badRequest("The jobs could not be checked. Try again.", {}, 503);
  }
}
