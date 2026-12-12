import type { BookingQuestion, MeetingAnswer } from "@/lib/booking/questions";
import type { Interval, ScheduleRules } from "@/lib/booking/schedule";

export type MeetingStatus = "booked" | "cancelled" | "no_show";
export type MeetingActor = "guest" | "host";

export type BookingBlock = Interval & { label: string };

export type BookingSettings = ScheduleRules & {
  hostName: string;
  hostTitle: string;
  notifyEmails: string[];
  meetingTitle: string;
  meetingUrl: string | null;
  reminderTime: string;
  remindersRanAt: string | null;
};

export type BookingCalendar = {
  settings: BookingSettings;
  blocks: BookingBlock[];
  questions: BookingQuestion[];
  busy: Interval[];
};

export type Meeting = Interval & {
  id: string;
  token: string;
  name: string;
  email: string;
  timezone: string;
  status: MeetingStatus;
  answers: MeetingAnswer[];
  sequence: number;
  createdAt: string;
  scheduledAt: string;
  remindedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: MeetingActor | null;
  cancelReason: string | null;
  hostNote: string | null;
  mailIssue: boolean;
};

export type MeetingEvent = {
  kind: "booked" | "moved" | "cancelled" | "no_show" | "reopened";
  actor: MeetingActor;
  fromStartsAt: string | null;
  toStartsAt: string | null;
  reason: string | null;
  createdAt: string;
};

export type MeetingEmailKind = "booked" | "moved" | "cancelled" | "reminder";
export type MeetingEmailStatus = "sent" | "failed" | "not_configured";

export type MeetingEmailLog = {
  kind: MeetingEmailKind;
  audience: MeetingActor;
  recipients: string[];
  status: MeetingEmailStatus;
  detail: string | null;
  createdAt: string;
};

export type MeetingDetail = Meeting & {
  events: MeetingEvent[];
  emails: MeetingEmailLog[];
};

export type PublicCalendar = {
  hostName: string;
  hostTitle: string;
  meetingTitle: string;
  durationMinutes: number;
  isAccepting: boolean;
  questions: BookingQuestion[];
  slots: string[];
};

export type PublicMeeting = Interval & {
  token: string;
  name: string;
  timezone: string;
  status: MeetingStatus;
  hostName: string;
  hostTitle: string;
  meetingTitle: string;
  meetingUrl: string | null;
  durationMinutes: number;
};

export type MeetingPhase = "upcoming" | "live" | "past" | "cancelled";

export function phaseOf(
  meeting: Pick<Meeting, "status" | "startsAt" | "endsAt">,
  now: number,
): MeetingPhase {
  if (meeting.status === "cancelled") return "cancelled";
  if (new Date(meeting.endsAt).getTime() <= now) return "past";
  if (new Date(meeting.startsAt).getTime() <= now) return "live";
  return "upcoming";
}
