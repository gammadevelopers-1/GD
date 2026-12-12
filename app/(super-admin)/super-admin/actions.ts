"use server";

import { revalidatePath } from "next/cache";

import {
  cancelMeeting,
  endOf,
  getBookingCalendar,
  getMeetingDetail,
  listMeetings,
  moveMeeting,
  openSlots,
  saveBookingQuestions,
  saveBookingSettings,
  setHostNote,
  setNoShow,
  type BookingFailure,
} from "@/data/booking";
import { requireSuperAdmin } from "@/data/super-admin";
import { failureText } from "@/lib/booking/http";
import {
  bookingOrigin,
  notifyBoth,
  sendGuestEmail,
} from "@/lib/booking/notify";
import { isInsideHours } from "@/lib/booking/schedule";
import { phaseOf, type MeetingDetail } from "@/lib/booking/types";
import {
  parseBlocks,
  parseQuestions,
  parseSettings,
} from "@/lib/booking/validate";
import { isUuid } from "@/lib/projects/validation";

export type ActionResult = { ok: boolean; message: string };

const no = (message: string): ActionResult => ({ ok: false, message });
const yes = (message: string): ActionResult => ({ ok: true, message });
const refused = (reason: BookingFailure) => no(failureText(reason));

const refresh = () => revalidatePath("/super-admin", "layout");

export async function saveSettings(input: {
  settings: unknown;
  blocks: unknown;
}): Promise<ActionResult> {
  await requireSuperAdmin();

  const settings = parseSettings(input?.settings);
  if (!settings.ok) return no(settings.error);
  const blocks = parseBlocks(input.blocks, settings.value.timezone);
  if (!blocks.ok) return no(blocks.error);

  const saved = await saveBookingSettings(settings.value, blocks.value);
  if (!saved.ok) return refused(saved.reason);
  refresh();

  const meetings = await listMeetings();
  const now = Date.now();
  const outside = meetings.ok
    ? meetings.data.filter(
        (meeting) =>
          phaseOf(meeting, now) === "upcoming" &&
          !isInsideHours(meeting, settings.value, blocks.value),
      ).length
    : 0;
  return yes(
    outside
      ? `Saved. ${outside} booked ${outside === 1 ? "meeting is" : "meetings are"} now outside your hours. ${outside === 1 ? "It stays" : "They stay"} booked until you move or cancel.`
      : "Saved.",
  );
}

export async function saveQuestions(input: unknown): Promise<ActionResult> {
  await requireSuperAdmin();

  const questions = parseQuestions(input);
  if (!questions.ok) return no(questions.error);
  const saved = await saveBookingQuestions(questions.value);
  if (!saved.ok) return refused(saved.reason);
  refresh();
  return yes("Questions saved.");
}

export async function loadMeeting(id: string): Promise<MeetingDetail | null> {
  await requireSuperAdmin();
  if (!isUuid(id)) return null;
  const meeting = await getMeetingDetail(id);
  return meeting.ok ? meeting.data : null;
}

export async function loadSlots(token: string): Promise<string[]> {
  await requireSuperAdmin();
  if (!isUuid(token)) return [];
  const calendar = await getBookingCalendar(token);
  return calendar.ok ? openSlots(calendar.data, { ignoreNotice: true }) : [];
}

async function open(id: string) {
  if (!isUuid(id)) return null;
  const detail = await getMeetingDetail(id);
  if (!detail.ok || !detail.data) return null;
  const calendar = await getBookingCalendar(detail.data.token);
  if (!calendar.ok) return null;
  return { meeting: detail.data, calendar: calendar.data };
}

const reasonOf = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, 1000) : "";

export async function rescheduleMeeting(input: {
  id: string;
  startsAt: string;
  reason: string;
}): Promise<ActionResult> {
  await requireSuperAdmin();

  const found = await open(input.id);
  if (!found) return no("That meeting was not found.");
  const { meeting, calendar } = found;
  if (input.startsAt === meeting.startsAt)
    return no("That is already the time of this meeting.");
  if (!openSlots(calendar, { ignoreNotice: true }).includes(input.startsAt))
    return refused("slot_taken");

  const reason = reasonOf(input.reason);
  const moved = await moveMeeting({
    id: meeting.id,
    startsAt: input.startsAt,
    endsAt: endOf(input.startsAt, calendar.settings),
    actor: "host",
    reason,
  });
  if (!moved.ok) return refused(moved.reason);

  const emailed = await notifyBoth("moved", {
    meeting: moved.data,
    settings: calendar.settings,
    origin: await bookingOrigin(),
    actor: "host",
    reason,
    previousStartsAt: meeting.startsAt,
  });
  refresh();
  return yes(
    emailed
      ? `Moved. ${meeting.name} has been emailed.`
      : `Moved, but the email to ${meeting.name} did not go out.`,
  );
}

export async function cancelMeetingAsHost(input: {
  id: string;
  reason: string;
}): Promise<ActionResult> {
  await requireSuperAdmin();

  const found = await open(input.id);
  if (!found) return no("That meeting was not found.");
  const reason = reasonOf(input.reason);
  const cancelled = await cancelMeeting({
    id: found.meeting.id,
    actor: "host",
    reason,
  });
  if (!cancelled.ok) return refused(cancelled.reason);

  const emailed = await notifyBoth("cancelled", {
    meeting: cancelled.data,
    settings: found.calendar.settings,
    origin: await bookingOrigin(),
    actor: "host",
    reason,
  });
  refresh();
  return yes(
    emailed
      ? `Cancelled. ${found.meeting.name} has been emailed.`
      : `Cancelled, but the email to ${found.meeting.name} did not go out.`,
  );
}

export async function markNoShow(
  id: string,
  noShow: boolean,
): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!isUuid(id)) return no("That meeting was not found.");
  const saved = await setNoShow(id, noShow === true);
  if (!saved.ok) return refused(saved.reason);
  refresh();
  return yes(noShow ? "Marked as no show." : "Marked as happened.");
}

export async function saveNote(
  id: string,
  note: string,
): Promise<ActionResult> {
  await requireSuperAdmin();
  if (!isUuid(id)) return no("That meeting was not found.");
  const saved = await setHostNote(id, String(note ?? "").slice(0, 4000));
  if (!saved.ok) return refused(saved.reason);
  refresh();
  return yes("Note saved.");
}

export async function sendReminderNow(id: string): Promise<ActionResult> {
  await requireSuperAdmin();

  const found = await open(id);
  if (!found) return no("That meeting was not found.");
  if (phaseOf(found.meeting, Date.now()) !== "upcoming")
    return refused("not_open");

  const sent = await sendGuestEmail("reminder", {
    meeting: found.meeting,
    settings: found.calendar.settings,
    origin: await bookingOrigin(),
    actor: "host",
  });
  refresh();
  return sent
    ? yes(`Reminder sent to ${found.meeting.email}.`)
    : no("The reminder did not go out. Check the email setup.");
}
