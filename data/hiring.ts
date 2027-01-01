import "server-only";

import { headers } from "next/headers";

import { configuredOrigin } from "@/lib/site/origin";
import { createClient } from "@/lib/supabase/server";
import { adminRpc } from "@/lib/supabase/admin";
import type {
  ApplicationStatus,
  CvType,
  GuideQuestion,
  InterviewAnswer,
  Verdict,
} from "@/lib/hiring/fields";

export type HiringResult<T = null> =
  { ok: true; data: T } | { ok: false; message: string };

export type CampaignRow = {
  id: string;
  slug: string;
  title: string;
  location: string;
  workType: string;
  about: string;
  question: string;
  isOpen: boolean;
  createdAt: string;
  // The interview guide: never shown on the public pages.
  interviewProcess: string;
  interviewGuide: GuideQuestion[];
  applications: number;
  fresh: number;
  // May change applicants' status: the Hiring tab with Write, or their own
  // access to this campaign with "can change".
  mayChange: boolean;
};

export type AccessRow = {
  id: string;
  kind: "team" | "outside";
  personId: string;
  fullName: string;
  email: string;
  canChange: boolean;
  signedIn: boolean;
};

export type HiringPerson = { id: string; name: string; email: string };

// Who is looking: their account id, and whether they run the whole Hiring tab.
export type HiringScope = { personId: string; manages: boolean };

export type ApplicationRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  link: string;
  note: string;
  cvName: string;
  cvSize: number;
  cvType: CvType;
  status: ApplicationStatus;
  createdAt: string;
  // Who added them from the dashboard; empty when they applied themselves.
  addedByName: string;
  // The interviews this person may see (see the migration), how many there
  // are in all, and the average score of the ones shown.
  interviews: InterviewRow[];
  interviewCount: number;
  averageScore: number | null;
  // Interview invites and bookings, newest first.
  bookings: BookingRow[];
  // The latest email with them, when the careers mailbox has any.
  lastMail: { direction: "in" | "out"; sentAt: string } | null;
};

export type BookingRow = {
  id: string;
  status: "invited" | "booked" | "cancelled";
  interviewerName: string;
  durationMinutes: number;
  timezone: string;
  fromDate: string;
  toDate: string;
  startsAt: string | null;
  endsAt: string | null;
  meetUrl: string | null;
  cancelledBy: "candidate" | "team" | null;
  createdAt: string;
};

export type Interviewer = {
  id: string;
  kind: "team" | "outside";
  name: string;
  email: string;
  calendarEmail: string | null;
  calendarSource: "own" | "sales" | null;
  isMe: boolean;
};

export type MyCalendar = {
  email: string;
  source: "own" | "sales";
  problem: string | null;
} | null;

// What the scheduling parts of a campaign page need.
export type Scheduling = {
  mayInvite: boolean;
  interviewers: Interviewer[];
  myCalendar: MyCalendar;
  // The careers mailbox, as anyone on hiring sees it.
  mailbox: {
    email: string;
    syncedAt: string | null;
    problem: string | null;
    canManage: boolean;
  } | null;
};

export type InterviewRow = {
  id: string;
  interviewerName: string;
  mine: boolean;
  heldOn: string;
  score: number;
  verdict: Verdict;
  notes: string;
  videoLink: string;
  transcript: string;
  answers: InterviewAnswer[];
  createdAt: string;
};

export type PublicRole = {
  id: string;
  slug: string;
  title: string;
  location: string;
  workType: string;
  about: string;
  question: string;
  isOpen: boolean;
};

export type OpenRole = {
  slug: string;
  title: string;
  location: string;
  workType: string;
};

const CAMPAIGN_FIELDS =
  "id, slug, title, location, work_type, about, question, is_open, created_at, interview_process, interview_guide";

type CampaignRecord = {
  id: string;
  slug: string;
  title: string;
  location: string;
  work_type: string;
  about: string;
  question: string;
  is_open: boolean;
  created_at: string;
  interview_process: string | null;
  interview_guide: unknown;
};

function guideOf(value: unknown): GuideQuestion[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      id: String(item.id ?? ""),
      question: String(item.question ?? ""),
      answer: String(item.answer ?? ""),
    }))
    .filter((item) => item.id && item.question);
}

function answersOf(value: unknown): InterviewAnswer[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      question: String(item.question ?? ""),
      note: String(item.note ?? ""),
    }))
    .filter((item) => item.question && item.note);
}

const toCampaign = (
  row: CampaignRecord,
  counts: { applications: number; fresh: number },
  mayChange: boolean,
): CampaignRow => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  location: row.location,
  workType: row.work_type,
  about: row.about,
  question: row.question ?? "",
  isOpen: row.is_open,
  createdAt: row.created_at,
  interviewProcess: row.interview_process ?? "",
  interviewGuide: guideOf(row.interview_guide),
  ...counts,
  mayChange,
});

// The campaigns this person was given that let them change status.
async function changeable(scope: HiringScope): Promise<Set<string> | "all"> {
  if (scope.manages) return "all";
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_hiring_access")
    .select("campaign_id")
    .or(`profile_id.eq.${scope.personId},client_user_id.eq.${scope.personId}`)
    .eq("can_change", true);
  return new Set((data ?? []).map((row) => String(row.campaign_id)));
}

const allowed = (set: Set<string> | "all", id: string) =>
  set === "all" || set.has(id);

// Row rules decide which campaigns come back: all of them for the Hiring tab,
// only the given ones for everybody else.
export async function getCampaigns(scope: HiringScope): Promise<CampaignRow[]> {
  const supabase = await createClient();
  const [{ data: campaigns }, { data: applications }, mine] = await Promise.all(
    [
      supabase
        .from("app_hiring_campaigns")
        .select(CAMPAIGN_FIELDS)
        .order("created_at", { ascending: false }),
      supabase.from("app_hiring_applications").select("campaign_id, status"),
      changeable(scope),
    ],
  );

  const counts = new Map<string, { applications: number; fresh: number }>();
  for (const row of applications ?? []) {
    const count = counts.get(row.campaign_id) ?? { applications: 0, fresh: 0 };
    count.applications += 1;
    if (row.status === "new") count.fresh += 1;
    counts.set(row.campaign_id, count);
  }

  return ((campaigns ?? []) as CampaignRecord[]).map((row) =>
    toCampaign(
      row,
      counts.get(row.id) ?? { applications: 0, fresh: 0 },
      allowed(mine, row.id),
    ),
  );
}

export async function getCampaign(
  id: string,
  scope: HiringScope,
): Promise<{
  campaign: CampaignRow;
  applications: ApplicationRow[];
} | null> {
  const supabase = await createClient();
  const [
    { data: campaign },
    { data: applications },
    mine,
    { data: interviews },
    { data: counted },
    { data: bookings },
    { data: mail },
  ] = await Promise.all([
    supabase
      .from("app_hiring_campaigns")
      .select(CAMPAIGN_FIELDS)
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("app_hiring_applications")
      .select(
        "id, full_name, email, phone, city, link, note, cv_name, cv_size, cv_type, status, created_at, added_by_name",
      )
      .eq("campaign_id", id)
      .order("created_at", { ascending: false }),
    changeable(scope),
    supabase
      .from("app_hiring_interviews")
      .select(
        "id, application_id, interviewer_profile_id, interviewer_client_id, interviewer_name, held_on, score, verdict, notes, video_link, transcript, answers, created_at",
      )
      .eq("campaign_id", id)
      .order("created_at"),
    supabase.rpc("app_hiring_interview_counts", { campaign: id }),
    supabase
      .from("app_hiring_bookings")
      .select(
        "id, application_id, status, interviewer_name, duration_minutes, timezone, from_date, to_date, starts_at, ends_at, meet_url, cancelled_by, created_at",
      )
      .eq("campaign_id", id)
      .order("created_at", { ascending: false }),
    supabase.rpc("app_hiring_mail_latest", { campaign: id }),
  ]);
  if (!campaign) return null;

  const lastMailOf = new Map<string, { direction: "in" | "out"; sentAt: string }>(
    (
      (mail ?? []) as {
        candidate_email: string;
        direction: "in" | "out";
        sent_at: string;
      }[]
    ).map((row) => [
      row.candidate_email,
      { direction: row.direction, sentAt: row.sent_at },
    ]),
  );

  const bookingsOf = new Map<string, BookingRow[]>();
  for (const row of bookings ?? []) {
    const list = bookingsOf.get(row.application_id) ?? [];
    list.push({
      id: row.id,
      status: row.status,
      interviewerName: row.interviewer_name,
      durationMinutes: row.duration_minutes,
      timezone: row.timezone,
      fromDate: row.from_date,
      toDate: row.to_date,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      meetUrl: row.meet_url,
      cancelledBy: row.cancelled_by,
      createdAt: row.created_at,
    });
    bookingsOf.set(row.application_id, list);
  }

  const byApplication = new Map<string, InterviewRow[]>();
  for (const row of interviews ?? []) {
    const list = byApplication.get(row.application_id) ?? [];
    list.push({
      id: row.id,
      interviewerName: row.interviewer_name || "Someone removed",
      mine:
        row.interviewer_profile_id === scope.personId ||
        row.interviewer_client_id === scope.personId,
      heldOn: row.held_on,
      score: row.score,
      verdict: row.verdict as Verdict,
      notes: row.notes,
      videoLink: row.video_link,
      transcript: row.transcript,
      answers: answersOf(row.answers),
      createdAt: row.created_at,
    });
    byApplication.set(row.application_id, list);
  }
  const totals = new Map<string, number>(
    (Array.isArray(counted) ? counted : []).map(
      (row: { application_id: string; interviews: number }) => [
        row.application_id,
        Number(row.interviews),
      ],
    ),
  );

  const rows: ApplicationRow[] = (applications ?? []).map((row) => {
    const seen = byApplication.get(row.id) ?? [];
    return {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      city: row.city,
      link: row.link,
      note: row.note,
      cvName: row.cv_name,
      cvSize: row.cv_size,
      cvType: row.cv_type as CvType,
      status: row.status as ApplicationStatus,
      createdAt: row.created_at,
      addedByName: row.added_by_name ?? "",
      interviews: seen,
      interviewCount: Math.max(totals.get(row.id) ?? 0, seen.length),
      averageScore: seen.length
        ? Math.round(
            (seen.reduce((sum, item) => sum + item.score, 0) / seen.length) *
              10,
          ) / 10
        : null,
      bookings: bookingsOf.get(row.id) ?? [],
      lastMail: lastMailOf.get(String(row.email).toLowerCase()) ?? null,
    };
  });

  return {
    campaign: toCampaign(
      campaign as CampaignRecord,
      {
        applications: rows.length,
        fresh: rows.filter((row) => row.status === "new").length,
      },
      allowed(mine, id),
    ),
    applications: rows,
  };
}

// Who may send interview invites here, who can interview, and the signed-in
// person's own calendar.
export async function getScheduling(campaignId: string): Promise<Scheduling> {
  const supabase = await createClient();
  const [{ data: may }, { data: people }, { data: mine }, { data: box }] =
    await Promise.all([
      supabase.rpc("app_hiring_may_invite", { campaign: campaignId }),
      supabase.rpc("app_hiring_interviewers", { campaign: campaignId }),
      supabase.rpc("app_my_calendar"),
      supabase.rpc("app_hiring_mailbox_status"),
    ]);
  const mailbox = box as Scheduling["mailbox"];
  const calendar = mine as {
    email?: string;
    source?: "own" | "sales";
    problem?: string | null;
  } | null;
  return {
    mayInvite: may === true,
    interviewers: (
      (people ?? []) as {
        person_id: string;
        kind: "team" | "outside";
        full_name: string;
        email: string;
        calendar_email: string | null;
        calendar_source: "own" | "sales" | null;
        is_me: boolean;
      }[]
    ).map((row) => ({
      id: row.person_id,
      kind: row.kind,
      name: row.full_name,
      email: row.email,
      calendarEmail: row.calendar_email,
      calendarSource: row.calendar_source,
      isMe: row.is_me,
    })),
    myCalendar:
      calendar?.email && calendar.source
        ? {
            email: calendar.email,
            source: calendar.source,
            problem: calendar.problem ?? null,
          }
        : null,
    mailbox: mailbox?.email ? mailbox : null,
  };
}

// Who was given this campaign. Empty for anyone without the Hiring tab.
export async function getCampaignAccess(id: string): Promise<AccessRow[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_hiring_access_list", {
    campaign: id,
  });
  if (!Array.isArray(data)) return [];
  return data.map((row: Record<string, unknown>) => ({
    id: String(row.id),
    kind: row.kind === "team" ? ("team" as const) : ("outside" as const),
    personId: String(row.person_id),
    fullName: String(row.full_name ?? ""),
    email: String(row.email ?? ""),
    canChange: Boolean(row.can_change),
    signedIn: Boolean(row.signed_in),
  }));
}

// Team members who can be given a campaign. The Super Admin sees them all already.
export async function getHiringPeople(): Promise<HiringPerson[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_profiles")
    .select("id, full_name, email, role, member_type")
    .eq("is_active", true)
    .is("archived_at", null)
    .order("full_name");
  return (data ?? [])
    .filter((row) => !(row.role === "owner" && row.member_type !== "admin"))
    .map((row) => ({
      id: String(row.id),
      name: String(row.full_name),
      email: String(row.email ?? ""),
    }));
}

// For the public careers pages. Read by the server, never by the browser.

export async function getOpenRoles(): Promise<OpenRole[]> {
  const result = await adminRpc("app_hiring_open_roles", {});
  if (!result.ok || !Array.isArray(result.data)) return [];
  return (result.data as Record<string, string>[]).map((row) => ({
    slug: row.slug,
    title: row.title,
    location: row.location,
    workType: row.work_type,
  }));
}

export async function getPublicRole(slug: string): Promise<PublicRole | null> {
  if (!/^[a-z0-9-]{3,90}$/.test(slug)) return null;
  const result = await adminRpc("app_hiring_role", { wanted: slug });
  if (!result.ok || !result.data) return null;
  const row = result.data as Record<string, unknown>;
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    location: String(row.location ?? ""),
    workType: String(row.work_type ?? ""),
    about: String(row.about ?? ""),
    question: String(row.question ?? ""),
    isOpen: Boolean(row.is_open),
  };
}

// Where the public careers links point: the site's own address.
export async function publicOrigin() {
  const configured = configuredOrigin();
  if (configured) return configured;
  const list = await headers();
  const host = list.get("host");
  if (!host) return "";
  const proto = list.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}
