import { NextResponse } from "next/server";

import { getLeads, getSalesAccess } from "@/data/sales";
import { toCsv } from "@/lib/sales/csv";
import { readFilters, readSort } from "@/lib/sales/filters";
import {
  ROLE_KIND_LABEL,
  STAGE_LABEL,
  TEMPERATURE_LABEL,
} from "@/lib/sales/stages";

export const dynamic = "force-dynamic";

const STEP = 1000;
const LIMIT = 20_000;

const HEADERS = [
  "Full name",
  "LinkedIn profile",
  "Company",
  "Role",
  "Job title",
  "Email",
  "Phone",
  "Location",
  "Stage",
  "Temperature",
  "Profile",
  "Campaign",
  "Starred",
  "Request sent",
  "Connected",
  "Message number",
  "What they replied",
  "Why they are coming",
  "Background",
  "Proposal",
  "Won service",
  "Won value",
  "Currency",
  "Lost reason",
  "Revisit on",
  "Added on",
];

export async function GET(request: Request) {
  const access = await getSalesAccess();
  if (!access.use) return new NextResponse("Not found", { status: 404 });

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = readFilters(params);
  const sort = readSort(params);
  const rows: (string | number | null)[][] = [];

  for (let skip = 0; skip < LIMIT; skip += STEP) {
    const page = await getLeads(filters, sort, skip, STEP);
    for (const lead of page.rows)
      rows.push([
        lead.fullName,
        lead.linkedinUrl,
        lead.company,
        lead.roleKind ? ROLE_KIND_LABEL[lead.roleKind] : "",
        lead.jobTitle,
        lead.email,
        lead.phone,
        lead.location,
        STAGE_LABEL[lead.stage],
        TEMPERATURE_LABEL[lead.temperature],
        lead.profile,
        lead.campaign,
        lead.starred ? "Yes" : "",
        lead.requestSentOn,
        lead.connectedOn,
        lead.messageNumber || null,
        lead.replySummary,
        lead.reason,
        lead.background,
        lead.proposalUrl,
        lead.wonService,
        lead.wonValue,
        lead.wonValue ? lead.wonCurrency : null,
        lead.lostReason,
        lead.revisitOn,
        lead.createdAt.slice(0, 10),
      ]);
    if (rows.length >= page.total || !page.rows.length) break;
  }

  return new NextResponse(toCsv(HEADERS, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
