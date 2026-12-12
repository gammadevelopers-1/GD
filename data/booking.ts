import "server-only";

import type { BookingQuestion, MeetingAnswer } from "@/lib/booking/questions";
import {
  listSlots,
  reminderDue,
  type Interval,
  type ScheduleRules,
} from "@/lib/booking/schedule";
import type {
  BookingBlock,
  BookingCalendar,
  BookingSettings,
  Meeting,
  MeetingActor,
  MeetingDetail,
  MeetingEmailKind,
  MeetingEmailStatus,
  PublicCalendar,
  PublicMeeting,
} from "@/lib/booking/types";
import { adminConfigured, adminRpc } from "@/lib/supabase/admin";

export type BookingFailure =
  "not_set_up" | "slot_taken" | "too_many_meetings" | "not_open" | "failed";

export type BookingResult<T> =
  { ok: true; data: T } | { ok: false; reason: BookingFailure };

function failureOf(message: string): BookingFailure {
  if (/could not find the function/i.test(message)) return "not_set_up";
  if (message.includes("slot_taken") || message.includes("no_overlap"))
    return "slot_taken";
  if (message.includes("too_many_meetings")) return "too_many_meetings";
  if (message.includes("not_open")) return "not_open";
  return "failed";
}

async function run<T>(
  fn: string,
  args: Record<string, unknown> = {},
): Promise<BookingResult<T>> {
  if (!adminConfigured()) return { ok: false, reason: "not_set_up" };
  const result = await adminRpc(fn, args);
  if (result.ok) return { ok: true, data: result.data as T };

  const reason = failureOf(result.message);
  if (reason === "failed") console.error(`[booking] ${fn}`, result.message);
  return { ok: false, reason };
}

const iso = (value: string) => new Date(value).toISOString();
const isoOrNull = (value: string | null) => (value ? iso(value) : null);

function toInterval<T extends Interval>(row: T): T {
  return { ...row, startsAt: iso(row.startsAt), endsAt: iso(row.endsAt) };
}

function toMeeting<T extends Meeting>(row: T): T {
  return {
    ...toInterval(row),
    createdAt: iso(row.createdAt),
    scheduledAt: iso(row.scheduledAt),
    remindedAt: isoOrNull(row.remindedAt),
    cancelledAt: isoOrNull(row.cancelledAt),
  };
}

export async function getBookingCalendar(
  exceptToken?: string,
): Promise<BookingResult<BookingCalendar>> {
  const result = await run<BookingCalendar | null>("app_booking_calendar", {
    except_token: exceptToken ?? null,
  });
  if (!result.ok) return result;
  if (!result.data) return { ok: false, reason: "not_set_up" };

  return {
    ok: true,
    data: {
      ...result.data,
      blocks: result.data.blocks.map(toInterval),
      busy: result.data.busy.map(toInterval),
    },
  };
}

export function openSlots(
  calendar: BookingCalendar,
  options: { ignoreNotice?: boolean } = {},
) {
  return listSlots({
    rules: calendar.settings,
    busy: calendar.busy,
    blocks: calendar.blocks,
    now: new Date(),
    ignoreNotice: options.ignoreNotice,
  });
}

export function toPublicCalendar(calendar: BookingCalendar): PublicCalendar {
  const { settings } = calendar;
  return {
    hostName: settings.hostName,
    hostTitle: settings.hostTitle,
    meetingTitle: settings.meetingTitle,
    durationMinutes: settings.durationMinutes,
    isAccepting: settings.isAccepting,
    questions: calendar.questions.filter((question) => question.visible),
    slots: openSlots(calendar),
  };
}

export function toPublicMeeting(
  meeting: Meeting,
  settings: BookingSettings,
): PublicMeeting {
  return {
    token: meeting.token,
    name: meeting.name,
    timezone: meeting.timezone,
    startsAt: meeting.startsAt,
    endsAt: meeting.endsAt,
    status: meeting.status,
    hostName: settings.hostName,
    hostTitle: settings.hostTitle,
    meetingTitle: settings.meetingTitle,
    meetingUrl: meeting.status === "booked" ? settings.meetingUrl : null,
    durationMinutes: settings.durationMinutes,
  };
}

export function endOf(startsAt: string, rules: ScheduleRules) {
  return new Date(
    new Date(startsAt).getTime() + rules.durationMinutes * 60_000,
  ).toISOString();
}

async function asMeeting(
  result: Promise<BookingResult<Meeting>>,
): Promise<BookingResult<Meeting>> {
  const settled = await result;
  return settled.ok ? { ok: true, data: toMeeting(settled.data) } : settled;
}

export function bookMeeting(payload: {
  name: string;
  email: string;
  timezone: string;
  startsAt: string;
  endsAt: string;
  answers: MeetingAnswer[];
  ipHash: string;
}) {
  return asMeeting(run<Meeting>("app_meeting_book", { payload }));
}

export function moveMeeting(input: {
  id: string;
  startsAt: string;
  endsAt: string;
  actor: MeetingActor;
  reason?: string;
  timezone?: string;
}) {
  return asMeeting(
    run<Meeting>("app_meeting_move", {
      meeting_id: input.id,
      slot_start: input.startsAt,
      slot_end: input.endsAt,
      actor: input.actor,
      reason: input.reason ?? null,
      guest_timezone: input.timezone ?? null,
    }),
  );
}

export function cancelMeeting(input: {
  id: string;
  actor: MeetingActor;
  reason?: string;
}) {
  return asMeeting(
    run<Meeting>("app_meeting_cancel", {
      meeting_id: input.id,
      actor: input.actor,
      reason: input.reason ?? null,
    }),
  );
}

export function setNoShow(id: string, noShow: boolean) {
  return run<null>("app_meeting_set_no_show", {
    meeting_id: id,
    no_show: noShow,
  });
}

export function setHostNote(id: string, note: string) {
  return run<null>("app_meeting_set_note", { meeting_id: id, note });
}

export async function listMeetings(): Promise<BookingResult<Meeting[]>> {
  const result = await run<Meeting[]>("app_meeting_list");
  return result.ok ? { ok: true, data: result.data.map(toMeeting) } : result;
}

export async function getMeetingByToken(
  token: string,
): Promise<BookingResult<Meeting | null>> {
  const result = await run<Meeting | null>("app_meeting_by_token", { token });
  if (!result.ok) return result;
  return { ok: true, data: result.data ? toMeeting(result.data) : null };
}

export async function getMeetingDetail(
  id: string,
): Promise<BookingResult<MeetingDetail | null>> {
  const result = await run<MeetingDetail | null>("app_meeting_detail", {
    meeting_id: id,
  });
  if (!result.ok) return result;
  return { ok: true, data: result.data ? toMeeting(result.data) : null };
}

export function saveBookingSettings(
  settings: Omit<BookingSettings, "remindersRanAt">,
  blocks: BookingBlock[],
) {
  return run<null>("app_booking_save_settings", {
    payload: { ...settings, blocks },
  });
}

export function saveBookingQuestions(questions: BookingQuestion[]) {
  return run<null>("app_booking_save_questions", { payload: questions });
}

export function logMeetingEmail(payload: {
  meetingId: string;
  kind: MeetingEmailKind;
  audience: MeetingActor;
  recipients: string[];
  status: MeetingEmailStatus;
  detail: string | null;
}) {
  return run<null>("app_meeting_log_email", { payload });
}

export async function remindersDue(
  reminderTime: string,
): Promise<BookingResult<Meeting[]>> {
  const result = await run<Meeting[]>("app_meeting_reminder_queue");
  if (!result.ok) return result;

  const now = new Date();
  return {
    ok: true,
    data: result.data.map(toMeeting).filter((meeting) =>
      reminderDue({
        startsAt: meeting.startsAt,
        timezone: meeting.timezone,
        scheduledAt: meeting.scheduledAt,
        reminderTime,
        now,
      }),
    ),
  };
}

export function claimReminder(meeting: Meeting) {
  return run<boolean>("app_meeting_claim_reminder", {
    meeting_id: meeting.id,
    expected_sequence: meeting.sequence,
  });
}

export function releaseReminder(meeting: Meeting) {
  return run<null>("app_meeting_release_reminder", {
    meeting_id: meeting.id,
    expected_sequence: meeting.sequence,
  });
}
