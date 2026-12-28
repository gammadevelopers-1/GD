import "server-only";

import { finish, firstName } from "@/lib/booking/email";
import { columnDays } from "@/lib/company/plan";
import { sendEmailQuietly } from "@/lib/notifications/send";
import { adminRpc } from "@/lib/supabase/admin";
import { reportHref } from "@/lib/work/report-week";

export type DueReport = {
  profile_id: string;
  email: string;
  name: string;
  week: string;
  whole: boolean;
};

// The email service takes two a second.
const EMAIL_GAP = 600;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function reportEmail(
  { name, week, whole }: Pick<DueReport, "name" | "week" | "whole">,
  origin: string | null,
) {
  const days = columnDays("week", week);
  const what = whole
    ? "The performance report of the team"
    : "Your performance report";
  return finish(`${what}, ${days}`, {
    origin,
    preheader: `${what} for ${days} is available.`,
    eyebrow: "Performance",
    heading: whole
      ? "The weekly report is available"
      : "Your weekly report is available",
    intro: [`Hi ${firstName(name)},`, `${what} for ${days} is available.`],
    when: null,
    rows: [],
    button: origin
      ? { label: "Open the report", href: `${origin}${reportHref(week)}` }
      : null,
    links: [],
    quiet: null,
  });
}

// Makes the weekly reports when it is time. Gives back who still needs the email.
export async function dueReports(): Promise<DueReport[]> {
  const result = await adminRpc("app_weekly_report_due", {});
  if (result.ok) return result.data as DueReport[];
  console.error("[performance] weekly report", result.message);
  return [];
}

export async function mailReports(due: DueReport[], origin: string | null) {
  let sent = 0;
  for (const item of due) {
    const { subject, body, html } = reportEmail(item, origin);
    const result = await sendEmailQuietly({
      to: item.email,
      subject,
      body,
      html,
    });
    if (result.sent) {
      sent += 1;
      await adminRpc("app_weekly_report_emailed", {
        target: item.week,
        accounts: [item.profile_id],
      });
    } else console.error("[performance]", result.reason, result.detail ?? "");
    await pause(EMAIL_GAP);
  }
  return sent;
}
