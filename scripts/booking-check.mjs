import { buildInvite } from "../lib/booking/invite.ts";
import { parseAnswers } from "../lib/booking/questions.ts";
import {
  clockOf,
  dayKey,
  formatDay,
  formatTime,
  isInsideHours,
  listSlots,
  reminderAt,
  reminderDue,
  zoneLabel,
  zonedToUtc,
} from "../lib/booking/schedule.ts";
import { callRpc, openBookingDb } from "./booking-db.mjs";

let pass = 0;
let fail = 0;

function check(name, actual, expected) {
  const got = JSON.stringify(actual);
  const want = JSON.stringify(expected);
  if (got === want) {
    pass += 1;
    console.log(`  ok   ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${name}\n         got ${got}\n        want ${want}`);
  }
}

const rules = (patch = {}) => ({
  timezone: "America/New_York",
  weeklyHours: Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6].map((day) => [day, [["09:00", "17:00"]]]),
  ),
  daysOff: [],
  durationMinutes: 30,
  stepMinutes: 30,
  bufferMinutes: 0,
  minNoticeHours: 0,
  maxDaysAhead: 2,
  isAccepting: true,
  ...patch,
});

const slots = (now, patch, rest = {}) =>
  listSlots({
    rules: rules(patch),
    busy: [],
    blocks: [],
    now: new Date(now),
    ...rest,
  });

console.log("\n1. One moment reads right in every region");
const winter = "2026-12-16T14:00:00.000Z";
for (const [zone, time, day] of [
  ["America/Los_Angeles", "6:00 AM", "2026-12-16"],
  ["America/New_York", "9:00 AM", "2026-12-16"],
  ["Europe/London", "2:00 PM", "2026-12-16"],
  ["Europe/Berlin", "3:00 PM", "2026-12-16"],
  ["Asia/Dubai", "6:00 PM", "2026-12-16"],
  ["Asia/Riyadh", "5:00 PM", "2026-12-16"],
  ["Asia/Karachi", "7:00 PM", "2026-12-16"],
  ["Australia/Sydney", "1:00 AM", "2026-12-17"],
]) {
  check(`${zone} time`, formatTime(winter, zone), time);
  check(`${zone} date`, dayKey(winter, zone), day);
}
check("label", zoneLabel(winter, "Asia/Dubai"), "Dubai time (GMT+4)");
check(
  "long date",
  formatDay(winter, "Asia/Dubai"),
  "Wednesday, 16 December 2026",
);

console.log("\n2. Clock changes move the right side");
for (const [date, london, karachi] of [
  ["2027-03-10", "2:00 PM", "7:00 PM"],
  ["2027-03-17", "1:00 PM", "6:00 PM"],
  ["2027-03-31", "2:00 PM", "6:00 PM"],
]) {
  const at = zonedToUtc(date, "09:00", "America/New_York");
  check(`${date} London`, formatTime(at, "Europe/London"), london);
  check(`${date} Karachi`, formatTime(at, "Asia/Karachi"), karachi);
}
const oddHours = {
  weeklyHours: { 0: [["01:00", "04:00"]] },
  maxDaysAhead: 1,
};
check(
  "the hour that is skipped is never offered",
  slots("2027-03-14T05:00:00Z", oddHours).map((at) =>
    clockOf(at, "America/New_York"),
  ),
  ["01:00", "01:30", "03:00", "03:30"],
);
check(
  "the hour that repeats gives real, different moments",
  new Set(slots("2027-11-07T04:00:00Z", oddHours)).size,
  8,
);

console.log("\n3. Only free times inside the hours are offered");
const monday = "2026-12-14T05:00:00Z";
const day = { maxDaysAhead: 1 };
const firstDay = (list) =>
  list.filter((at) => dayKey(at, "America/New_York") === "2026-12-14");
check("16 half hours in 9 to 5", firstDay(slots(monday, day)).length, 16);
check(
  "notice hides early times",
  slots("2026-12-14T14:00:00Z", { ...day, minNoticeHours: 4 })[0],
  "2026-12-14T18:00:00.000Z",
);
check(
  "a day off is empty",
  firstDay(slots(monday, { ...day, daysOff: ["2026-12-14"] })).length,
  0,
);
check("closed calendar is empty", slots(monday, { isAccepting: false }), []);
const busy = [
  { startsAt: "2026-12-14T15:00:00Z", endsAt: "2026-12-14T15:30:00Z" },
];
check(
  "a booked time is gone",
  firstDay(slots(monday, day, { busy })).includes("2026-12-14T15:00:00.000Z"),
  false,
);
check(
  "a 30 minute gap also takes the times on each side",
  firstDay(slots(monday, { ...day, bufferMinutes: 30 }, { busy })).length,
  13,
);
check(
  "a blocked time takes every slot it touches",
  firstDay(
    slots(monday, day, {
      blocks: [
        { startsAt: "2026-12-14T19:10:00Z", endsAt: "2026-12-14T20:10:00Z" },
      ],
    }),
  ).length,
  13,
);
const overnight = {
  timezone: "Asia/Karachi",
  weeklyHours: { 1: [["19:00", "03:00"]] },
  maxDaysAhead: 2,
};
const nightSlots = slots("2026-12-14T05:00:00Z", overnight);
check("hours can run past midnight", nightSlots.length, 16);
check(
  "the last one starts at 2:30 AM the next day",
  [
    dayKey(nightSlots.at(-1), "Asia/Karachi"),
    clockOf(nightSlots.at(-1), "Asia/Karachi"),
  ],
  ["2026-12-15", "02:30"],
);
check(
  "a meeting after midnight counts as inside those hours",
  isInsideHours(
    { startsAt: "2026-12-14T21:00:00Z", endsAt: "2026-12-14T21:30:00Z" },
    rules(overnight),
    [],
  ),
  true,
);

console.log("\n4. The reminder goes at 8:30 in the guest's own morning");
const remind = (startsAt, zone) => {
  const at = reminderAt(startsAt, zone, "08:30");
  return `${dayKey(at, zone)} ${clockOf(at, zone)}`;
};
check(
  "Dubai",
  remind("2026-12-16T12:30:00Z", "Asia/Dubai"),
  "2026-12-16 08:30",
);
check(
  "New York",
  remind("2026-12-16T20:00:00Z", "America/New_York"),
  "2026-12-16 08:30",
);
check(
  "London",
  remind("2026-12-16T12:30:00Z", "Europe/London"),
  "2026-12-16 08:30",
);
check(
  "an 8 AM meeting is reminded an hour before, not after it",
  remind("2026-12-16T13:00:00Z", "America/New_York"),
  "2026-12-16 07:00",
);
const due = (patch) =>
  reminderDue({
    startsAt: "2026-12-16T12:30:00Z",
    timezone: "Asia/Dubai",
    scheduledAt: "2026-12-14T10:00:00Z",
    reminderTime: "08:30",
    now: new Date("2026-12-16T04:31:00Z"),
    ...patch,
  });
check("due at 8:31", due({}), true);
check("not at 8:29", due({ now: new Date("2026-12-16T04:29:00Z") }), false);
check(
  "not once it has started",
  due({ now: new Date("2026-12-16T12:30:00Z") }),
  false,
);
check(
  "not for someone who booked that same morning",
  due({ scheduledAt: "2026-12-16T06:00:00Z" }),
  false,
);

console.log("\n5. Answers are checked against the questions");
const question = (patch) => ({
  id: "q",
  kind: "short_text",
  label: "Q",
  hint: "",
  placeholder: "",
  options: [],
  required: true,
  visible: true,
  core: null,
  ...patch,
});
const answer = (patch, value) => {
  const result = parseAnswers([question(patch)], { q: value });
  return result.ok ? (result.answers[0]?.value ?? "") : "refused";
};
const options = ["A", "B", "C"];
check("required and blank", answer({}, "  "), "refused");
check("optional and blank", answer({ required: false }, ""), "");
check("hidden questions are skipped", answer({ visible: false }, ""), "");
check("made up option", answer({ kind: "dropdown", options }, "Z"), "refused");
check("real option", answer({ kind: "dropdown", options }, "B"), "B");
check(
  "pick many",
  answer({ kind: "multi_choice", options }, ["C", "A"]),
  "A, C",
);
check(
  "pick many, made up",
  answer({ kind: "multi_choice", options }, ["A", "Z"]),
  "refused",
);
check("bad email", answer({ kind: "email" }, "nope"), "refused");
check("bad phone", answer({ kind: "phone" }, "call me"), "refused");
check(
  "link gets https",
  answer({ kind: "url" }, "gamma.com"),
  "https://gamma.com/",
);
check("bad link", answer({ kind: "url" }, "javascript:alert(1)"), "refused");

console.log("\n6. The calendar invite");
const invite = buildInvite(
  {
    id: "abc",
    name: "Sara, Malik",
    email: "sara@example.com",
    startsAt: winter,
    endsAt: "2026-12-16T14:30:00Z",
    sequence: 2,
  },
  {
    hostName: "Ghulam",
    hostEmail: "host@example.com",
    meetingTitle: "Intro call",
    meetingUrl: "https://meet.google.com/abc-defg-hij",
  },
  "REQUEST",
  "https://example.com/book/manage/00000000-0000-0000-0000-000000000000",
);
check("start in UTC", invite.includes("DTSTART:20261216T140000Z"), true);
check("change number", invite.includes("SEQUENCE:2"), true);
check("comma escaped", invite.includes("Ghulam and Sara\\, Malik"), true);
check(
  "no line over 75 bytes",
  invite.split("\r\n").every((line) => Buffer.byteLength(line) <= 75),
  true,
);

console.log("\n7. The database rules");
const db = await openBookingDb();
const rpc = (fn, args = {}) => callRpc(db, fn, args);
const refused = (promise) =>
  promise.then(
    () => "accepted",
    (error) => error.message,
  );
const inDays = (days, minutes = 0) =>
  new Date(Date.now() + days * 86_400_000 + minutes * 60_000).toISOString();
const book = (start, end, email = "a@example.com") =>
  rpc("app_meeting_book", {
    payload: {
      name: "Guest",
      email,
      timezone: "Asia/Dubai",
      startsAt: start,
      endsAt: end,
      answers: [],
    },
  });

const calendar = await rpc("app_booking_calendar");
check(
  "name and email questions exist",
  calendar.questions.filter((q) => q.core).length,
  2,
);
const first = await book(inDays(1), inDays(1, 30));
check("first booking is saved", first.status, "booked");
check(
  "same time again",
  await refused(book(inDays(1), inDays(1, 30), "b@example.com")),
  "slot_taken",
);
check(
  "overlapping time",
  await refused(book(inDays(1, 15), inDays(1, 45), "b@example.com")),
  "slot_taken",
);
const race = await Promise.allSettled([
  book(inDays(2), inDays(2, 30), "c@example.com"),
  book(inDays(2), inDays(2, 30), "d@example.com"),
]);
check(
  "two at once, one wins",
  race.filter((r) => r.status === "fulfilled").length,
  1,
);
await book(inDays(3), inDays(3, 30));
await book(inDays(4), inDays(4, 30));
check(
  "a fourth open meeting on one email",
  await refused(book(inDays(5), inDays(5, 30))),
  "too_many_meetings",
);

const moved = await rpc("app_meeting_move", {
  meeting_id: first.id,
  slot_start: inDays(6),
  slot_end: inDays(6, 30),
  actor: "guest",
});
check("move bumps the change number", moved.sequence, 1);
check(
  "the old time is free again",
  (await book(inDays(1), inDays(1, 30), "e@example.com")).status,
  "booked",
);
check(
  "cannot move onto a taken time",
  await refused(
    rpc("app_meeting_move", {
      meeting_id: first.id,
      slot_start: inDays(3),
      slot_end: inDays(3, 30),
      actor: "guest",
    }),
  ),
  "slot_taken",
);
const cancelled = await rpc("app_meeting_cancel", {
  meeting_id: first.id,
  actor: "guest",
  reason: "Busy",
});
check(
  "cancel",
  [cancelled.status, cancelled.cancelledBy, cancelled.cancelReason],
  ["cancelled", "guest", "Busy"],
);
check(
  "cannot cancel twice",
  await refused(
    rpc("app_meeting_cancel", { meeting_id: first.id, actor: "guest" }),
  ),
  "not_open",
);
check(
  "cannot mark a future meeting as no show",
  await refused(
    rpc("app_meeting_set_no_show", { meeting_id: moved.id, no_show: true }),
  ),
  "not_open",
);
const detail = await rpc("app_meeting_detail", { meeting_id: first.id });
check(
  "history is kept",
  detail.events.map((event) => event.kind),
  ["cancelled", "moved", "booked"],
);

const soon = await book(inDays(0, 120), inDays(0, 150), "f@example.com");
check(
  "reminder queue finds it",
  (await rpc("app_meeting_reminder_queue"))[0].id,
  soon.id,
);
const claims = [
  await rpc("app_meeting_claim_reminder", {
    meeting_id: soon.id,
    expected_sequence: 0,
  }),
  await rpc("app_meeting_claim_reminder", {
    meeting_id: soon.id,
    expected_sequence: 0,
  }),
];
check("only one run can send it", claims, [true, false]);

const withoutEmail = calendar.questions.filter((q) => q.core !== "email");
check(
  "email question cannot be removed",
  await refused(rpc("app_booking_save_questions", { payload: withoutEmail })),
  "The name and email questions cannot be removed.",
);
await rpc("app_booking_save_questions", {
  payload: [...calendar.questions].reverse(),
});
check(
  "questions keep their new order",
  (await rpc("app_booking_calendar")).questions.map((q) => q.id),
  calendar.questions.map((q) => q.id).reverse(),
);
for (const role of ["anon", "authenticated"]) {
  await db.exec(`set role ${role}`);
  check(
    `${role} cannot read meetings`,
    /permission denied/.test(
      await refused(db.query("select * from public.app_meetings")),
    ),
    true,
  );
  check(
    `${role} cannot book directly`,
    /permission denied/.test(await refused(book(inDays(9), inDays(9, 30)))),
    true,
  );
  await db.exec("reset role");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
