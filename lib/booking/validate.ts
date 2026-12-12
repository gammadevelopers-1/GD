import {
  hasOptions,
  isEmail,
  QUESTION_KINDS,
  QUESTION_LIMITS,
  type BookingQuestion,
  type QuestionKind,
} from "@/lib/booking/questions";
import {
  addDays,
  clockOf,
  dayKey,
  isClock,
  isDateKey,
  isTimezone,
  runsOvernight,
  zonedToUtc,
  type HoursWindow,
  type WeeklyHours,
} from "@/lib/booking/schedule";
import type { BookingBlock, BookingSettings } from "@/lib/booking/types";

export type BlockRow = {
  key: string;
  date: string;
  from: string;
  to: string;
  label: string;
};

export type SettingsDraft = Omit<BookingSettings, "remindersRanAt">;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bad = (error: string) => ({ ok: false, error }) as const;

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const whole = (value: unknown, min: number, max: number) =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : null;

export function blockToRow(block: BookingBlock, timezone: string): BlockRow {
  return {
    key: block.startsAt + block.label,
    date: dayKey(block.startsAt, timezone),
    from: clockOf(block.startsAt, timezone),
    to: clockOf(block.endsAt, timezone),
    label: block.label,
  };
}

export function rowIsValid(row: Omit<BlockRow, "key">) {
  return (
    isDateKey(row.date) &&
    isClock(row.from) &&
    isClock(row.to) &&
    row.from !== row.to
  );
}

export function rowToBlock(
  row: Omit<BlockRow, "key">,
  timezone: string,
): BookingBlock {
  const endDate = runsOvernight([row.from, row.to])
    ? addDays(row.date, 1)
    : row.date;
  return {
    startsAt: zonedToUtc(row.date, row.from, timezone).toISOString(),
    endsAt: zonedToUtc(endDate, row.to, timezone).toISOString(),
    label: row.label.trim().slice(0, 120),
  };
}

function parseHours(raw: unknown): WeeklyHours | null {
  if (!raw || typeof raw !== "object") return null;
  const hours: WeeklyHours = {};
  for (const [day, windows] of Object.entries(raw)) {
    if (!/^[0-6]$/.test(day) || !Array.isArray(windows) || windows.length > 8)
      return null;
    const clean: HoursWindow[] = [];
    for (const window of windows) {
      if (!Array.isArray(window)) return null;
      const [from, to] = window;
      if (!isClock(from) || !isClock(to) || from === to) return null;
      clean.push([from, to]);
    }
    if (clean.length)
      hours[day] = clean.sort((a, b) => a[0].localeCompare(b[0]));
  }
  return hours;
}

export function parseSettings(raw: unknown): Parsed<SettingsDraft> {
  const body = (raw ?? {}) as Record<string, unknown>;

  const hostName = text(body.hostName, 80);
  if (!hostName) return bad("Add the host name.");
  const meetingTitle = text(body.meetingTitle, 120);
  if (!meetingTitle) return bad("Add a meeting name.");

  const notifyEmails = [
    ...new Set(
      (Array.isArray(body.notifyEmails) ? body.notifyEmails : [])
        .map((email) => text(email, 254).toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (!notifyEmails.length)
    return bad("Add at least one email for your own notifications.");
  if (notifyEmails.length > 10) return bad("Ten emails at most.");
  const wrong = notifyEmails.find((email) => !isEmail(email));
  if (wrong) return bad(`${wrong} does not look like an email.`);

  let meetingUrl: string | null = text(body.meetingUrl, 500) || null;
  if (meetingUrl) {
    try {
      const url = new URL(meetingUrl);
      if (url.protocol !== "https:") throw new Error();
      meetingUrl = url.toString();
    } catch {
      return bad("The meeting link must start with https://");
    }
  }

  if (!isTimezone(body.timezone)) return bad("Pick a time zone.");
  const weeklyHours = parseHours(body.weeklyHours);
  if (!weeklyHours)
    return bad("Check the weekly hours. Start and end must be different.");

  const daysOff = Array.isArray(body.daysOff) ? body.daysOff : [];
  if (!daysOff.every(isDateKey) || daysOff.length > 366)
    return bad("Check the days off.");

  const durationMinutes = whole(body.durationMinutes, 10, 240);
  const stepMinutes = whole(body.stepMinutes, 5, 240);
  const bufferMinutes = whole(body.bufferMinutes, 0, 240);
  const minNoticeHours = whole(body.minNoticeHours, 0, 336);
  const maxDaysAhead = whole(body.maxDaysAhead, 1, 180);
  if (
    durationMinutes === null ||
    stepMinutes === null ||
    bufferMinutes === null
  )
    return bad("Check the meeting length and gap.");
  if (minNoticeHours === null)
    return bad("Notice must be between 0 and 336 hours.");
  if (maxDaysAhead === null)
    return bad("Days ahead must be between 1 and 180.");
  if (!isClock(body.reminderTime) || body.reminderTime === "24:00")
    return bad("Pick a reminder time.");

  return {
    ok: true,
    value: {
      hostName,
      hostTitle: text(body.hostTitle, 120),
      notifyEmails,
      meetingTitle,
      meetingUrl,
      timezone: body.timezone,
      weeklyHours,
      daysOff: [...new Set(daysOff)].sort(),
      durationMinutes,
      stepMinutes,
      bufferMinutes,
      minNoticeHours,
      maxDaysAhead,
      reminderTime: body.reminderTime,
      isAccepting: body.isAccepting === true,
    },
  };
}

export function parseBlocks(
  raw: unknown,
  timezone: string,
): Parsed<BookingBlock[]> {
  if (!Array.isArray(raw) || raw.length > 200)
    return bad("Check the blocked times.");
  const blocks: BookingBlock[] = [];
  for (const item of raw) {
    const body = (item ?? {}) as Record<string, unknown>;
    const row = {
      date: text(body.date, 10),
      from: text(body.from, 5),
      to: text(body.to, 5),
      label: text(body.label, 120),
    };
    if (!rowIsValid(row))
      return bad("Each blocked time needs a date, a start and an end.");
    blocks.push(rowToBlock(row, timezone));
  }
  return { ok: true, value: blocks };
}

export function parseQuestions(raw: unknown): Parsed<BookingQuestion[]> {
  if (!Array.isArray(raw)) return bad("Check the questions.");
  if (raw.length > QUESTION_LIMITS.count)
    return bad(`${QUESTION_LIMITS.count} questions at most.`);

  const questions: BookingQuestion[] = [];
  for (const item of raw) {
    const body = (item ?? {}) as Record<string, unknown>;
    const id = text(body.id, 36);
    const label = text(body.label, QUESTION_LIMITS.label);
    const core =
      body.core === "name" || body.core === "email" ? body.core : null;
    const kind: QuestionKind | undefined =
      core === "name"
        ? "short_text"
        : core === "email"
          ? "email"
          : QUESTION_KINDS.find((known) => known === body.kind);

    if (!UUID.test(id) || !kind) return bad("Check the questions.");
    if (!label) return bad("Every question needs its text.");

    const options = hasOptions(kind)
      ? [
          ...new Set(
            (Array.isArray(body.options) ? body.options : [])
              .map((option) =>
                text(option, QUESTION_LIMITS.option).replace(/,/g, " "),
              )
              .map((option) => option.replace(/\s+/g, " ").trim())
              .filter(Boolean),
          ),
        ]
      : [];
    if (hasOptions(kind) && options.length < 2)
      return bad(`"${label}" needs at least two options.`);
    if (options.length > QUESTION_LIMITS.options)
      return bad(
        `"${label}" can have ${QUESTION_LIMITS.options} options at most.`,
      );

    questions.push({
      id,
      kind,
      label,
      hint: text(body.hint, QUESTION_LIMITS.hint),
      placeholder: text(body.placeholder, QUESTION_LIMITS.placeholder),
      options,
      required: core ? true : body.required === true,
      visible: core ? true : body.visible === true,
      core,
    });
  }

  if (
    new Set(questions.map((question) => question.id)).size !== questions.length
  )
    return bad("Check the questions.");
  if (
    questions.filter((question) => question.core === "name").length !== 1 ||
    questions.filter((question) => question.core === "email").length !== 1
  )
    return bad("The name and email questions have to stay.");

  return { ok: true, value: questions };
}
