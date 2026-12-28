import { registerHooks } from "node:module";

import { openPortalDb } from "./portal-local/database.mjs";

registerHooks({
  resolve(name, context, next) {
    return next(
      name.startsWith("@/")
        ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href
        : name,
      context,
    );
  },
});
const { cleanLinkedin } = await import("../lib/sales/linkedin.ts");
const { guessFields, parseCsv, readRows, toCsv } =
  await import("../lib/sales/csv.ts");
const { placeDay, slotAt, weekOf } = await import("../lib/sales/week.ts");
const { leadSplit } = await import("../lib/sales/split.ts");
const { nextStep } = await import("../lib/sales/next.ts");
const { untilLabel } = await import("../lib/sales/status.ts");
const {
  googleAsks,
  readGoogle,
  readHiringPage,
  jobKind,
  payLabel,
  readHimalayas,
  readJobspresso,
  readWeWorkRemotely,
} = await import("../lib/sales/job-feeds.ts");
const { KEYED_SOURCES, jobsLink, otherBoards, readJobFilters } =
  await import("../lib/sales/jobs.ts");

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

console.log("\n1. LinkedIn links and CSV files");
const same = "https://www.linkedin.com/in/jane-doe";
for (const link of [
  "linkedin.com/in/jane-doe",
  "https://www.linkedin.com/in/jane-doe/",
  "https://www.linkedin.com/in/jane-doe?trk=people",
])
  check(link, cleanLinkedin(link), same);
check("other site", cleanLinkedin("https://example.com/in/jane"), null);
check("look alike site", cleanLinkedin("https://evil-linkedin.com/in/x"), null);

const table = parseCsv(
  '﻿First Name;Last Name;Profile URL;Company;Job Title\r\nJane;Doe;linkedin.com/in/jane-doe;"Doe; Sons";Co-founder\r\nJane;Doe;https://linkedin.com/in/jane-doe/;x;y\r\nNo;Link;;x;y\r\n',
);
const fields = guessFields(table.headers);
check("columns guessed", fields, [
  "firstName",
  "lastName",
  "linkedinUrl",
  "company",
  "jobTitle",
]);
const rows = readRows(table, fields);
check(
  "good row",
  [rows[0].row.fullName, rows[0].row.company],
  ["Jane Doe", "Doe; Sons"],
);
check("founder found in the title", rows[0].row.roleKind, "founder");
check(
  "bad rows",
  rows.slice(1).map((row) => row.problem),
  ["Twice in this file", "No LinkedIn profile"],
);
check(
  "a formula is not exported as a formula",
  toCsv(["a"], [["=1+1"]]).includes("'=1+1"),
  true,
);

console.log("\n2. Calendar week");
check("week starts on Monday", weekOf("2026-12-20")[0], "2026-12-14");
check(
  "6 PM in Karachi",
  slotAt("2026-12-22", 18 * 60, "Asia/Karachi"),
  "2026-12-22T13:00:00.000Z",
);
const meetingAt = (id, from, to) => ({
  id,
  startsAt: `2026-12-22T${from}:00.000Z`,
  endsAt: `2026-12-22T${to}:00.000Z`,
});
const placed = placeDay(
  [
    meetingAt("a", "04:00", "05:00"),
    meetingAt("b", "04:30", "05:00"),
    meetingAt("c", "06:00", "06:30"),
  ],
  "2026-12-22",
  "Asia/Karachi",
);
check(
  "meetings at the same time sit side by side",
  placed.map((item) => [item.entry.id, item.top, item.column, item.columns]),
  [
    ["a", 540, 0, 2],
    ["b", 570, 1, 2],
    ["c", 660, 0, 1],
  ],
);

const leadAt = (stage, more = {}) => ({
  stage,
  requestSentOn: null,
  messageNumber: 0,
  nextMessageOn: null,
  wonValue: null,
  wonCurrency: null,
  revisitOn: null,
  ...more,
});
const nextOf = (lead, call = null) => {
  const { line, late, main, other } = nextStep(lead, call, "2026-12-19", 4);
  return [line, late, main, other];
};
const karachi = (clock) => Date.parse(`2026-12-19T${clock}:00+05:00`);
const until = (startsAt, clock) =>
  untilLabel(new Date(startsAt).toISOString(), karachi(clock), "Asia/Karachi");
check(
  "how long until a meeting",
  [
    until("2026-12-19T20:00:00+05:00", "19:35"),
    until("2026-12-19T20:00:00+05:00", "19:59"),
    until("2026-12-19T20:00:00+05:00", "17:00"),
    until("2026-12-20T00:30:00+05:00", "20:00"),
    until("2026-12-24T20:00:00+05:00", "23:00"),
    until("2026-12-19T20:00:00+05:00", "20:05"),
  ],
  [
    "In 25 minutes",
    "In 1 minute",
    "In 3 hours",
    "Tomorrow",
    "In 5 days",
    "Now",
  ],
);
check("a new lead needs a request", nextOf(leadAt("sourced")), [
  "Send a connection request",
  false,
  "request_sent",
  null,
]);
check(
  "a late message comes first",
  nextOf(leadAt("messaged", { messageNumber: 1, nextMessageOn: "2026-12-18" })),
  ["Message 2 due yesterday", true, "message", "reply"],
);
check(
  "a message for later does not push",
  nextOf(leadAt("messaged", { messageNumber: 1, nextMessageOn: "2026-12-22" })),
  ["Message 2 due 22 Dec", false, "reply", "message"],
);
check(
  "no more messages after the last one",
  nextOf(leadAt("messaged", { messageNumber: 4 })),
  ["Message 4 sent", false, "reply", null],
);
check(
  "moved back to connected, the number goes on",
  nextOf(leadAt("connected", { messageNumber: 1 })),
  ["Connected, send message 2", false, "message", "reply"],
);
check("a reply leads to a meeting", nextOf(leadAt("replied")), [
  "They replied, book a meeting",
  false,
  "book",
  "plan",
]);
check(
  "a booked meeting wins over the stage",
  nextOf(leadAt("replied"), {
    when: "Sun 20 Dec, 8:00 PM",
    ended: false,
    link: false,
  }),
  ["Meeting Sun 20 Dec, 8:00 PM", false, "meeting", null],
);
check(
  "an ended meeting asks the host how it went",
  nextOf(leadAt("meeting_booked"), {
    when: "",
    ended: true,
    link: true,
    canFill: true,
  }),
  ["How did the meeting go?", true, "result", "no_show"],
);
check(
  "whoever booked it can only say it did not happen",
  nextOf(leadAt("meeting_booked"), {
    when: "",
    ended: true,
    link: true,
    canFill: false,
    host: "Ghulam",
  }),
  ["Waiting for Ghulam to say how it went", false, null, "no_show"],
);
check(
  "a lead after a meeting with nothing planned is late",
  nextOf(leadAt("meeting_done")),
  ["No next step yet", true, "plan", "proposal_sent"],
);
check(
  "the planned step comes first",
  nextOf(
    leadAt("meeting_done", {
      nextStep: {
        title: "Send portfolio",
        owner: "Ahmed",
        dueOn: "2026-12-18",
      },
    }),
  ),
  ["Send portfolio, Ahmed, yesterday", true, "done", "proposal_sent"],
);
check(
  "a lead who did not show up needs a new time",
  nextOf(leadAt("meeting_booked", { flag: "no_show", misses: 2 })),
  ["They missed 2 meetings, ask for a new time", true, "rebook", "link"],
);
check(
  "every lead is in one part only",
  leadSplit({ leads: 34, contacted: 25, replied: 8 }),
  { replied: 8, quiet: 17, waiting: 9 },
);

const { db } = await openPortalDb("memory://");
const OWNER = "d0f00000-0000-4000-8000-000000000001";
const SELLER = "d0f00000-0000-4000-8000-000000000002";
const MEMBER = "d0f00000-0000-4000-8000-000000000003";
for (const [id, name, role] of [
  [OWNER, "Host", "owner"],
  [SELLER, "Seller", "member"],
  [MEMBER, "Member", "member"],
])
  await db.query("select dev.add_account($1)", [
    JSON.stringify({
      id,
      email: `${name.toLowerCase()}@gamma.test`,
      password: "x",
      app_metadata: { role },
      user_metadata: { full_name: name },
    }),
  ]);

async function call(user, fn, args = {}) {
  const role =
    user === "server" ? "service_role" : user ? "authenticated" : "anon";
  const names = Object.keys(args);
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: user === "server" ? undefined : user, role }),
    ]);
    await tx.exec(`set local role ${role}`);
    const { rows: found } = await tx.query(
      `select public.${fn}(${names.map((name, i) => `${name} => $${i + 1}`).join(", ")}) as out`,
      names.map((name) => args[name]),
    );
    return found[0].out;
  });
}

async function refused(user, fn, args) {
  try {
    await call(user, fn, args);
    return "allowed";
  } catch (error) {
    return error.message;
  }
}

const at = (days, hour) => {
  const date = new Date(Date.now() + days * 86_400_000);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
};
const slot = (start) => ({
  slot_start: start.toISOString(),
  slot_end: new Date(start.getTime() + 30 * 60_000).toISOString(),
});
const day = async (days) =>
  (
    await db.query("select (private.sales_today() + $1::int)::text as on_day", [
      days,
    ])
  ).rows[0].on_day;
const stageOf = async (id) =>
  (await call(OWNER, "app_sales_person", { target: id })).person.stage;

console.log("\n3. Who can open it");
check(
  "visitor",
  /permission denied/.test(await refused(null, "app_sales_board")),
  true,
);
check(
  "member without access",
  (await refused(MEMBER, "app_sales_board")) !== "allowed",
  true,
);
check(
  "member cannot give access",
  (await refused(MEMBER, "app_sales_set_access", {
    target: MEMBER,
    can_use: true,
    can_setup: true,
    can_review: true,
  })) !== "allowed",
  true,
);
await call(OWNER, "app_sales_set_access", {
  target: SELLER,
  can_use: true,
  can_setup: true,
  can_review: false,
});
check("seller", (await call(SELLER, "app_sales_access")).use, true);
check(
  "seller cannot open the dashboard",
  (await refused(SELLER, "app_sales_dashboard")) !== "allowed",
  true,
);
check(
  "seller cannot read the Google login",
  /permission denied/.test(await refused(SELLER, "app_sales_google_secret")),
  true,
);
for (const name of ["people", "meetings", "google", "files"]) {
  const direct = await db
    .transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      return tx.query(`select * from public.app_sales_${name}`);
    })
    .then(() => "open")
    .catch(() => "closed");
  check(`table ${name}`, direct, "closed");
}
await db.query("update public.app_sales_settings set host_id = $1", [OWNER]);

console.log("\n4. One person, one page");
const person = {
  fullName: "Jane Doe",
  linkedinUrl: same,
  company: "Doe and Sons",
  roleKind: "founder",
  background: "Two shops",
};
const jane = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: person,
});
check(
  "same profile refused",
  await refused(SELLER, "app_sales_save_person", {
    target: null,
    payload: {
      fullName: "J",
      linkedinUrl: "https://linkedin.com/in/Jane-Doe/",
    },
  }),
  `person_exists:${jane}:Seller already has this lead.`,
);
const blank = { target: null, payload: { fullName: "", linkedinUrl: "" } };
check(
  "nothing required, twice",
  [
    typeof (await call(SELLER, "app_sales_save_person", blank)),
    typeof (await call(SELLER, "app_sales_save_person", blank)),
  ],
  ["string", "string"],
);

console.log("\n5. Booking needs no context");
const when = at(3, 14);
const full = { ...person, reason: "Loses bookings" };
const booked = await call(SELLER, "app_sales_book", {
  target: jane,
  person,
  ...slot(when),
});
check(
  "booked",
  [booked.status, await stageOf(jane)],
  ["booked", "meeting_booked"],
);
check(
  "past time refused",
  (await refused(SELLER, "app_sales_book", {
    target: null,
    person: { ...full, linkedinUrl: `${same}-2` },
    ...slot(at(-1, 14)),
  })) !== "allowed",
  true,
);
check(
  "same time refused",
  (await refused(SELLER, "app_sales_book", {
    target: null,
    person: { ...full, linkedinUrl: `${same}-3` },
    ...slot(when),
  })) !== "allowed",
  true,
);
const taken = await call("server", "app_booking_calendar");
check(
  "busy on the public calendar",
  JSON.stringify(taken.busy ?? taken).includes(when.toISOString().slice(0, 16)),
  true,
);

console.log("\n6. After the meeting");
const doc = (text) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: text ? [{ type: "text", text }] : [] },
  ],
});
check(
  "cannot mark done before it starts",
  (await refused(OWNER, "app_sales_finish_meeting", {
    target: booked.id,
  })) !== "allowed",
  true,
);
check(
  "a transcript before it starts does not finish it",
  (
    await call(OWNER, "app_sales_save_transcript", {
      target: booked.id,
      transcript: doc("Prep"),
    })
  ).finished,
  false,
);
await db.query(
  "update public.app_sales_meetings set starts_at = now() - interval '1 hour', ends_at = now() - interval '30 minutes' where id = $1",
  [booked.id],
);
check(
  "a blank transcript does not finish it",
  (
    await call(OWNER, "app_sales_save_transcript", {
      target: booked.id,
      transcript: doc("   "),
    })
  ).finished,
  false,
);
check(
  "an action item needs words",
  (await refused(OWNER, "app_sales_save_step", {
    target: null,
    person_id: jane,
    meeting_id: booked.id,
    title: " ",
    side: null,
    owner_id: null,
    due_on: null,
  })) !== "allowed",
  true,
);
await call(OWNER, "app_sales_save_step", {
  target: null,
  person_id: jane,
  meeting_id: booked.id,
  title: "Send plan",
  side: null,
  owner_id: null,
  due_on: null,
});
const items = (await call(OWNER, "app_sales_meeting", { target: booked.id }))
  .steps;
check(
  "only words needed, it goes to whoever added it",
  [items.length, items[0].ownerId, items[0].dueOn, items[0].side],
  [1, OWNER, null, "ours"],
);
check(
  "still booked until someone marks it",
  (await call(OWNER, "app_sales_meeting", { target: booked.id })).meeting
    .status,
  "booked",
);
check(
  "pasting the transcript marks it done",
  (
    await call(OWNER, "app_sales_save_transcript", {
      target: booked.id,
      transcript: doc("Good call, wants a plan"),
    })
  ).finished,
  true,
);
const after = await call(OWNER, "app_sales_meeting", { target: booked.id });
check(
  "done, stage moves on, transcript kept",
  [
    after.meeting.status,
    await stageOf(jane),
    after.transcript.content[0].content[0].text,
  ],
  ["done", "meeting_done", "Good call, wants a plan"],
);
check(
  "saving again does not finish twice",
  (
    await call(OWNER, "app_sales_save_transcript", {
      target: booked.id,
      transcript: doc("Good call, wants a plan by Friday"),
    })
  ).finished,
  false,
);
await call(OWNER, "app_sales_remove_step", { target: items[0].id });
check(
  "a finished meeting can lose its last action item",
  (await call(OWNER, "app_sales_meeting", { target: booked.id })).steps.length,
  0,
);
await call(OWNER, "app_sales_save_step", {
  target: null,
  person_id: jane,
  meeting_id: booked.id,
  title: "Send plan",
  side: "ours",
  owner_id: OWNER,
  due_on: await day(1),
});
await call(SELLER, "app_sales_save_person", {
  target: jane,
  payload: { company: "New name" },
});
check(
  "context stays as it was at the call",
  (await call(OWNER, "app_sales_meeting", { target: booked.id })).meeting
    .context.company,
  "Doe and Sons",
);

console.log("\n7. Stages never ask for anything");
const lead = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: {
    fullName: "Lead",
    linkedinUrl: "https://www.linkedin.com/in/lead-1",
  },
});
for (const stage of [
  "request_sent",
  "connected",
  "messaged",
  "replied",
  "lost",
  "proposal_sent",
  "won",
  "nurture",
]) {
  await call(SELLER, "app_sales_move", {
    target: lead,
    to_stage: stage,
    fields: {},
  });
  check(`${stage} saved with nothing filled`, await stageOf(lead), stage);
}
const moved = (await call(SELLER, "app_sales_person", { target: lead })).person;
check(
  "dates default to today",
  [moved.requestSentOn, moved.connectedOn, moved.messageNumber],
  [await day(0), await day(0), 1],
);
check(
  "a revisit date must be after today",
  (await refused(SELLER, "app_sales_move", {
    target: lead,
    to_stage: "nurture",
    fields: { date: await day(0) },
  })) !== "allowed",
  true,
);
await call(SELLER, "app_sales_move", {
  target: lead,
  to_stage: "replied",
  fields: { replySummary: "Tell me more" },
});
check(
  "the reply is kept when given",
  (await call(SELLER, "app_sales_person", { target: lead })).person
    .replySummary,
  "Tell me more",
);
check(
  "Meeting before it is booked",
  [
    await refused(SELLER, "app_sales_move", {
      target: lead,
      to_stage: "meeting_booked",
      fields: {},
    }),
    await stageOf(lead),
  ],
  ["allowed", "meeting_booked"],
);
await call(SELLER, "app_sales_move", {
  target: lead,
  to_stage: "nurture",
  fields: { date: await day(1) },
});
await db.query(
  "update public.app_sales_people set revisit_on = private.sales_today() where id = $1",
  [lead],
);
await call(SELLER, "app_sales_board");
check("back to Replied on the revisit date", await stageOf(lead), "replied");

console.log("\n8. Import");
const people = [1, 2, 3].map((n) => ({
  fullName: `Import ${n}`,
  linkedinUrl: `https://www.linkedin.com/in/import-${n}`,
}));
const batch = "d0f00000-0000-4000-8000-0000000000aa";
const args = {
  batch,
  file_name: "a.csv",
  defaults: {},
  people: JSON.stringify([...people, { fullName: "Jane", linkedinUrl: same }]),
};
check("added and skipped", await call(SELLER, "app_sales_import", args), {
  added: 3,
  skipped: 1,
  updated: 0,
});
check("again adds nobody", await call(SELLER, "app_sales_import", args), {
  added: 0,
  skipped: 4,
  updated: 0,
});
const found = await call(SELLER, "app_sales_import_matches", {
  urls: [
    ...people.map((item) => item.linkedinUrl),
    "https://www.linkedin.com/in/nobody-yet",
  ],
  ids: [],
});
check(
  "finds who is already in Sales",
  found.map((item) => item.fullName).sort(),
  ["Import 1", "Import 2", "Import 3"],
);
check(
  "updates only the ticked ones",
  await call(SELLER, "app_sales_import", {
    batch,
    file_name: "a.csv",
    defaults: {},
    people: JSON.stringify([
      { ...people[0], company: "New Co", update: true },
      { ...people[1], company: "Skipped Co" },
    ]),
  }),
  { added: 0, skipped: 1, updated: 1 },
);
check(
  "ticked one has the new company, the other kept its old one",
  (
    await db.query(
      "select full_name, company from public.app_sales_people where full_name in ('Import 1', 'Import 2') order by full_name",
    )
  ).rows.map((row) => row.company),
  ["New Co", ""],
);
check(
  "an empty cell does not wipe a saved value",
  await call(SELLER, "app_sales_import", {
    batch,
    file_name: "a.csv",
    defaults: {},
    people: JSON.stringify([{ ...people[0], company: "", update: true }]),
  }),
  { added: 0, skipped: 0, updated: 1 },
);
check(
  "company still there",
  (
    await db.query(
      "select company from public.app_sales_people where full_name = 'Import 1'",
    )
  ).rows[0].company,
  "New Co",
);

console.log("\n9. Reminders");
const bob = await call(SELLER, "app_sales_book", {
  target: null,
  person: {
    ...full,
    fullName: "Bob",
    linkedinUrl: "https://www.linkedin.com/in/bob",
  },
  ...slot(at(4, 15)),
});
await db.query(
  "update public.app_sales_meetings set starts_at = now() + interval '25 minutes', ends_at = now() + interval '80 minutes', scheduled_at = now() - interval '1 day' where id = $1",
  [bob.id],
);
await db.query(
  "update public.app_sales_steps set due_on = private.sales_today() - 2",
);
await db.query(
  "update public.app_sales_settings set digest_time = '00:00', digest_on = null",
);
const first = await call("server", "app_sales_reminders");
check(
  "half an hour before",
  first.soon.map((item) => item.name),
  ["Bob"],
);
check(
  "overdue reaches the host and the lead owner",
  first.digest.map((item) => item.name).sort(),
  ["Host", "Seller"],
);
const second = await call("server", "app_sales_reminders");
check(
  "only once",
  [second.soon.length, second.results.length, second.digest.length],
  [0, 0, 0],
);
await db.query(
  "update public.app_sales_meetings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = $1",
  [bob.id],
);
check(
  "the ended meeting asks the host how it went",
  await call("server", "app_sales_reminders").then(() =>
    db
      .query(
        "select distinct title from public.app_notifications where kind = 'sales_notes_due' and profile_id = $1 and title like '%Bob%'",
        [OWNER],
      )
      .then(({ rows }) => rows.map((row) => row.title)),
  ),
  ["How did the meeting with Bob go?"],
);
await call(OWNER, "app_sales_no_show", { target: bob.id });
check(
  "a missed meeting stays in Meeting with a No show label",
  [
    await stageOf(bob.personId),
    (await call(OWNER, "app_sales_person", { target: bob.personId })).person
      .flag,
  ],
  ["meeting_booked", "no_show"],
);

console.log("\n10. Campaigns");
await call(SELLER, "app_sales_save_campaign", {
  target: null,
  payload: { name: "", profileName: "" },
});
await call(SELLER, "app_sales_save_campaign", {
  target: null,
  payload: { name: "Car rentals UAE", profileName: "Ghulam" },
});
const campaigns = await call(SELLER, "app_sales_campaign_list");
const rentals = campaigns.find((item) => item.name === "Car rentals UAE");
check(
  "saved with nothing filled in",
  campaigns.some((item) => item.name === "" && item.profileName === ""),
  true,
);
check("profile is typed", [rentals.profileName, rentals.leads], ["Ghulam", 0]);
await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: {
    fullName: "In a campaign",
    linkedinUrl: "",
    campaignId: rentals.id,
  },
});
const counted = (await call(SELLER, "app_sales_campaign_list")).find(
  (item) => item.id === rentals.id,
);
check(
  "counts its leads, none contacted yet",
  [counted.leads, counted.contacted, counted.replied],
  [1, 0, 0],
);
check(
  "closed to people without Sales",
  (await refused(MEMBER, "app_sales_campaign_list")) !== "allowed",
  true,
);

console.log("\n11. A LinkedIn profile for each file");
const ghulam = await call(SELLER, "app_sales_add_profile", {
  profile_name: "Ghulam",
});
check(
  "same name is the same profile",
  await call(SELLER, "app_sales_add_profile", { profile_name: " ghulam " }),
  ghulam,
);
const abubakar = await call(SELLER, "app_sales_add_profile", {
  profile_name: "Abubakar",
});
const colours = (await call(SELLER, "app_sales_options")).profiles
  .filter((item) => item.id === ghulam || item.id === abubakar)
  .map((item) => item.color);
check("each profile has its own colour", colours[0] !== colours[1], true);
for (const [n, profileId] of [
  [1, ghulam],
  [2, abubakar],
  [3, abubakar],
]) {
  await call(SELLER, "app_sales_save_person", {
    target: null,
    payload: {
      fullName: `Profile lead ${n}`,
      linkedinUrl: `https://www.linkedin.com/in/profile-lead-${n}`,
      campaignId: rentals.id,
      profileId,
    },
  });
}
check(
  "a campaign lists its profiles, most leads first",
  (await call(SELLER, "app_sales_campaign_list"))
    .find((item) => item.id === rentals.id)
    .profiles.map((item) => [item.name, item.leads]),
  [
    ["Abubakar", 2],
    ["Ghulam", 1],
  ],
);

console.log("\n12. Delete a campaign forever");
check(
  "not while it is active",
  (await refused(SELLER, "app_sales_delete_campaign", {
    target: rentals.id,
  })) !== "allowed",
  true,
);
await call(SELLER, "app_sales_archive_setup", {
  what: "campaign",
  target: rentals.id,
  archived: true,
});
check(
  "closed to people without Sales",
  (await refused(MEMBER, "app_sales_delete_campaign", {
    target: rentals.id,
  })) !== "allowed",
  true,
);
check(
  "gives back the files to remove",
  await call(SELLER, "app_sales_delete_campaign", { target: rentals.id }),
  [],
);
const left = await db.query(
  "select (select count(*) from public.app_sales_campaigns where id = $1)::int as campaigns, (select count(*) from public.app_sales_people where campaign_id = $1)::int as people",
  [rentals.id],
);
check(
  "the campaign and its leads are gone",
  [left.rows[0].campaigns, left.rows[0].people],
  [0, 0],
);

console.log("\n13. Person page boxes");
const boxed = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: {
    fullName: "Boxes",
    linkedinUrl: "https://www.linkedin.com/in/boxes",
    companyLinkedinUrl: "https://www.linkedin.com/company/boxes",
    companyWebsite: "https://boxes.example.com/",
  },
});
await call(SELLER, "app_sales_save_person", {
  target: boxed,
  payload: { callPrep: "Wants a demo on Monday" },
});
await call(SELLER, "app_sales_save_person", {
  target: boxed,
  payload: { replySummary: "Said yes to a call" },
});
const boxPage = await call(SELLER, "app_sales_person", { target: boxed });
const boxes = boxPage.person;
check(
  "quick saves share one timeline line",
  (
    await db.query(
      "select count(*)::int as lines from public.app_sales_events where person_id = $1 and kind = 'context'",
      [boxed],
    )
  ).rows[0].lines,
  1,
);
check(
  "company links and notes before the call are kept",
  [boxes.companyLinkedinUrl, boxes.companyWebsite, boxes.callPrep],
  [
    "https://www.linkedin.com/company/boxes",
    "https://boxes.example.com/",
    "Wants a demo on Monday",
  ],
);
await call(SELLER, "app_sales_import", {
  batch: "d0f00000-0000-4000-8000-0000000000bb",
  file_name: "links.csv",
  defaults: { profileId: "", campaignId: "", ownerId: SELLER },
  people: [
    {
      fullName: "Linked",
      linkedinUrl: "https://www.linkedin.com/in/linked-import",
      companyLinkedinUrl: "https://www.linkedin.com/company/linked",
      companyWebsite: "https://linked.example.com/",
    },
  ],
});
const linked = await db.query(
  "select company_linkedin_url, company_website from public.app_sales_people where linkedin_url = $1",
  ["https://www.linkedin.com/in/linked-import"],
);
check(
  "import keeps the company links",
  [linked.rows[0]?.company_linkedin_url, linked.rows[0]?.company_website],
  ["https://www.linkedin.com/company/linked", "https://linked.example.com/"],
);

console.log("\n14. Star and Dormant");
await call(SELLER, "app_sales_save_campaign", {
  target: null,
  payload: { name: "Stars", profileName: "" },
});
const starCampaign = (await call(SELLER, "app_sales_campaign_list")).find(
  (item) => item.name === "Stars",
).id;
const starIds = [];
for (const n of [1, 2, 3]) {
  const id = await call(SELLER, "app_sales_save_person", {
    target: null,
    payload: {
      fullName: `Star ${n}`,
      linkedinUrl: `https://www.linkedin.com/in/star-${n}`,
    },
  });
  await db.query(
    "update public.app_sales_people set campaign_id = $1, created_at = now() - make_interval(days => $2) where id = $3",
    [starCampaign, n, id],
  );
  starIds.push(id);
}
const starList = async (filters = {}) =>
  call(SELLER, "app_sales_leads", {
    filters: JSON.stringify({ campaign: starCampaign, ...filters }),
  });
await call(SELLER, "app_sales_set_star", { target: starIds[2], starred: true });
check(
  "a starred lead goes to the top",
  (await starList()).rows.map((row) => row.fullName),
  ["Star 3", "Star 1", "Star 2"],
);
check("the star shows on the lead", (await starList()).rows[0].starred, true);
check(
  "bulk star and unstar",
  await call(SELLER, "app_sales_bulk", {
    targets: `{${starIds[1]},${starIds[2]}}`,
    change: JSON.stringify({ kind: "star", value: "on" }),
  }),
  { failed: 0, changed: 2, problem: null },
);
await call(SELLER, "app_sales_set_star", {
  target: starIds[2],
  starred: false,
});
check(
  "starred first, then newest",
  (await starList()).rows.map((row) => row.fullName),
  ["Star 2", "Star 1", "Star 3"],
);
await call(SELLER, "app_sales_move", {
  target: starIds[0],
  to_stage: "dormant",
  fields: "{}",
});
const shown = await starList();
check(
  "dormant leave the list and are counted",
  [shown.total, shown.dormant, shown.rows.map((row) => row.fullName)],
  [2, 1, ["Star 2", "Star 3"]],
);
check(
  "the Dormant filter shows them",
  (await starList({ stage: "dormant" })).rows.map((row) => row.fullName),
  ["Star 1"],
);
check(
  "search still finds a dormant lead",
  (await starList({ search: "Star 1" })).rows.map((row) => row.fullName),
  ["Star 1"],
);
check(
  "bulk can move leads to Dormant",
  await call(SELLER, "app_sales_bulk", {
    targets: `{${starIds[2]}}`,
    change: JSON.stringify({ kind: "stage", value: "dormant", fields: {} }),
  }),
  { failed: 0, changed: 1, problem: null },
);

await call(SELLER, "app_sales_save_campaign", {
  target: null,
  payload: { name: "Many", profileName: "" },
});
const manyCampaign = (await call(SELLER, "app_sales_campaign_list")).find(
  (item) => item.name === "Many",
).id;
const manyIds = [];
for (const n of [1, 2, 3])
  manyIds.push(
    await call(SELLER, "app_sales_save_person", {
      target: null,
      payload: {
        fullName: `Many ${n}`,
        linkedinUrl: `https://www.linkedin.com/in/many-${n}`,
      },
    }),
  );
await db.query(
  "update public.app_sales_people set campaign_id = $1, profile_id = null where id = any($2)",
  [manyCampaign, manyIds],
);
const manyProfile = await call(SELLER, "app_sales_add_profile", {
  profile_name: "Second profile",
});
const many = (ids, changes) =>
  call(SELLER, "app_sales_bulk", {
    targets: `{${ids.join()}}`,
    change: JSON.stringify({ kind: "many", changes }),
  });
const manyList = (filters = {}) =>
  call(SELLER, "app_sales_leads", {
    filters: JSON.stringify({ campaign: manyCampaign, ...filters }),
  });
check(
  "stage and profile change in one go",
  await many(manyIds.slice(0, 2), [
    { kind: "stage", value: "request_sent", fields: {} },
    { kind: "profile", value: manyProfile },
    { kind: "temperature", value: "hot" },
  ]),
  { failed: 0, changed: 2, problem: null },
);
const both = await manyList({ stage: "request_sent" });
check(
  "both leads have all of it",
  both.rows.map((row) => [row.stage, row.profileId, row.temperature]),
  Array(2).fill(["request_sent", manyProfile, "hot"]),
);
check(
  "each stage is counted, also behind a stage filter",
  [both.total, both.stages, (await manyList()).total],
  [2, { sourced: 1, request_sent: 2 }, 3],
);
check(
  "the counts follow the profile filter",
  (await manyList({ profile: manyProfile })).stages,
  { request_sent: 2 },
);
const half = await many(
  [manyIds[2]],
  [
    { kind: "profile", value: manyProfile },
    { kind: "owner", value: "d0f00000-0000-4000-8000-0000000000ff" },
  ],
);
check(
  "a lead that refuses one change keeps none",
  [half.changed, half.failed, (await manyList()).stages.sourced],
  [0, 1, 1],
);
check(
  "its profile did not change",
  (await manyList({ stage: "sourced" })).rows[0].profileId ?? null,
  null,
);
check(
  "remove cannot hide in a list of changes",
  (await refused(SELLER, "app_sales_bulk", {
    targets: `{${manyIds[2]}}`,
    change: JSON.stringify({ kind: "many", changes: [{ kind: "remove" }] }),
  })) !== "allowed",
  true,
);

console.log("\n15. Repeats with another LinkedIn link");
const waalaxyId = "ACwAAAtestRepeat123";
await call(SELLER, "app_sales_import", {
  batch: "d0f00000-0000-4000-8000-0000000000cc",
  file_name: "first.csv",
  defaults: {},
  people: JSON.stringify([
    {
      fullName: "Vanity Link",
      linkedinUrl: "https://www.linkedin.com/in/vanity-link",
      linkedinId: waalaxyId,
    },
  ]),
});
const repeat = await call(SELLER, "app_sales_import_matches", {
  urls: [
    `https://www.linkedin.com/in/${waalaxyId}`,
    "https://www.linkedin.com/in/brand-new",
  ],
  ids: [waalaxyId, "ACwAAAbrandNew999"],
});
check(
  "the same id with another link counts as already in Sales",
  repeat.map((item) => [item.url, item.fullName]),
  [[`https://www.linkedin.com/in/${waalaxyId}`, "Vanity Link"]],
);
check(
  "importing it again does not add a second person",
  await call(SELLER, "app_sales_import", {
    batch: "d0f00000-0000-4000-8000-0000000000dd",
    file_name: "second.csv",
    defaults: {},
    people: JSON.stringify([
      {
        fullName: "Vanity Link",
        linkedinUrl: `https://www.linkedin.com/in/${waalaxyId}`,
        linkedinId: waalaxyId,
      },
    ]),
  }),
  { added: 0, skipped: 1, updated: 0 },
);
check(
  "ticked to update, it updates the person found by id",
  await call(SELLER, "app_sales_import", {
    batch: "d0f00000-0000-4000-8000-0000000000ee",
    file_name: "third.csv",
    defaults: {},
    people: JSON.stringify([
      {
        fullName: "Vanity Link",
        company: "Found By Id",
        linkedinUrl: `https://www.linkedin.com/in/${waalaxyId}`,
        linkedinId: waalaxyId,
        update: true,
      },
    ]),
  }),
  { added: 0, skipped: 0, updated: 1 },
);
const byId = await db.query(
  "select count(*)::int as n, max(company) as company from public.app_sales_people where linkedin_id = $1",
  [waalaxyId],
);
check(
  "still one person, with the new company",
  [byId.rows[0].n, byId.rows[0].company],
  [1, "Found By Id"],
);
const typed = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: {
    fullName: "Typed",
    linkedinUrl: "https://www.linkedin.com/in/ACwAAAtyped456",
  },
});
const typedRow = await db.query(
  "select linkedin_id from public.app_sales_people where id = $1",
  [typed],
);
check(
  "an ACwAA link fills the id by itself",
  typedRow.rows[0].linkedin_id,
  "ACwAAAtyped456",
);

console.log("\n16. Book a meeting with context");
const keysSorted = (value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort())
      : item,
  );
const mia = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: {
    fullName: "Mia",
    linkedinUrl: "https://www.linkedin.com/in/mia-books",
  },
});
await call(SELLER, "app_sales_move", {
  target: mia,
  to_stage: "meeting_booked",
  fields: {},
});
const brief = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Lead: ", marks: [{ type: "bold" }] },
        { type: "text", text: "Hot" },
      ],
    },
    {
      type: "heading",
      attrs: { level: 3 },
      content: [{ type: "text", text: "LinkedIn conversation" }],
    },
  ],
};
const hour = at(5, 10);
const miaMeeting = await call(SELLER, "app_sales_book", {
  target: mia,
  person: { fullName: "Mia", email: "mia@example.com" },
  slot_start: hour.toISOString(),
  slot_end: new Date(hour.getTime() + 60 * 60_000).toISOString(),
  brief,
});
check(
  "booked for an hour with the context",
  [
    (new Date(miaMeeting.endsAt) - new Date(miaMeeting.startsAt)) / 60_000,
    keysSorted(miaMeeting.brief),
    await stageOf(mia),
  ],
  [60, keysSorted(brief), "meeting_booked"],
);
check(
  "timeline says meeting",
  (
    await db.query(
      "select count(*)::int as found from public.app_sales_events where person_id = $1 and title like 'Meeting booked for%'",
      [mia],
    )
  ).rows[0].found,
  1,
);
const edited = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Ask about their fleet size" }],
    },
  ],
};
await call(OWNER, "app_sales_save_brief", {
  target: miaMeeting.id,
  brief: edited,
});
check(
  "context saved from the meeting page",
  keysSorted(
    (await call(OWNER, "app_sales_meeting", { target: miaMeeting.id })).meeting
      .brief,
  ),
  keysSorted(edited),
);
check(
  "context must be a document",
  (await refused(OWNER, "app_sales_save_brief", {
    target: miaMeeting.id,
    brief: [{ type: "text", text: "old shape" }],
  })) !== "allowed",
  true,
);
check(
  "longer than 8 hours refused",
  (await refused(SELLER, "app_sales_book", {
    target: null,
    person: { fullName: "Long" },
    slot_start: at(6, 1).toISOString(),
    slot_end: new Date(at(6, 1).getTime() + 9 * 3_600_000).toISOString(),
  })) !== "allowed",
  true,
);
await call(SELLER, "app_sales_cancel", { target: miaMeeting.id });
check(
  "cancelled, still at Meeting to book again",
  [
    (await call(OWNER, "app_sales_meeting", { target: miaMeeting.id })).meeting
      .status,
    await stageOf(mia),
  ],
  ["cancelled", "meeting_booked"],
);
const again = await call(SELLER, "app_sales_book", {
  target: mia,
  person: { fullName: "Mia" },
  ...slot(at(5, 12)),
});
check("booked again after cancelling", again.status, "booked");

console.log("\n17. Notes on a lead");
const fresh = await call(SELLER, "app_sales_person", { target: mia });
check(
  "new notes start empty, the history comes along",
  [keysSorted(fresh.notes), "events" in fresh],
  [keysSorted({ type: "doc", content: [] }), true],
);
await call(SELLER, "app_sales_save_notes", { target: mia, notes: edited });
check(
  "notes saved and read back on both pages",
  [
    keysSorted((await call(OWNER, "app_sales_person", { target: mia })).notes),
    keysSorted(
      (await call(OWNER, "app_sales_meeting", { target: again.id })).notes,
    ),
    keysSorted((await call(OWNER, "app_sales_notes", { target: mia })).notes),
  ],
  [keysSorted(edited), keysSorted(edited), keysSorted(edited)],
);
check(
  "notes must be a document",
  (await refused(SELLER, "app_sales_save_notes", {
    target: mia,
    notes: [],
  })) !== "allowed",
  true,
);
check(
  "people without Sales cannot read notes",
  (await refused(MEMBER, "app_sales_notes", { target: mia })) !== "allowed",
  true,
);
check(
  "stage words say Meeting",
  (
    await db.query(
      "select private.sales_stage_label('meeting_booked') as label",
    )
  ).rows[0].label,
  "Meeting",
);

console.log("\n18. Meeting emails");
await call(OWNER, "app_sales_save_notify", {
  emails: [" Team@Example.com", "team@example.com", "second@example.com"],
});
check(
  "list saved clean, in order, and shown in options",
  (await call(SELLER, "app_sales_options")).settings.notifyEmails,
  ["team@example.com", "second@example.com"],
);
check(
  "a bad email is refused",
  (await refused(OWNER, "app_sales_save_notify", {
    emails: ["not an email"],
  })) !== "allowed",
  true,
);
check(
  "more than 10 is refused",
  (await refused(OWNER, "app_sales_save_notify", {
    emails: Array.from({ length: 11 }, (_, n) => `p${n}@example.com`),
  })) !== "allowed",
  true,
);
check(
  "only setup people change the list",
  (await refused(MEMBER, "app_sales_save_notify", {
    emails: ["x@example.com"],
  })) !== "allowed",
  true,
);
check(
  "the server reads the list",
  await call("server", "app_sales_meeting_inboxes"),
  ["team@example.com", "second@example.com"],
);
check(
  "people cannot read the list as the server does",
  (await refused(OWNER, "app_sales_meeting_inboxes", {})) !== "allowed",
  true,
);
const pickedOwner = async (also) => {
  await db.query(
    "update public.app_sales_meetings set also_ids = $1 where id = $2",
    [also, again.id],
  );
  return call("server", "app_sales_meeting_inboxes", { target: again.id });
};
const usual = ["team@example.com", "second@example.com"];
const withOwner = await pickedOwner([OWNER]);
check(
  "a picked teammate gets the emails too, others do not",
  [withOwner.slice(0, 2), withOwner.length, await pickedOwner([])],
  [usual, 3, usual],
);
check(
  "someone without sales access is left out",
  await pickedOwner([MEMBER]),
  usual,
);
await pickedOwner([]);
await call(OWNER, "app_sales_save_notify", { emails: [] });
await db.query(
  "insert into public.app_sales_google (account_email, ciphertext, nonce, auth_tag, key_version) values ('host@example.com', 'x', 'x', 'x', 1) on conflict (id) do update set account_email = excluded.account_email",
);
check(
  "empty list falls back to the connected calendar",
  await call("server", "app_sales_meeting_inboxes"),
  ["host@example.com"],
);
await db.query("delete from public.app_sales_google");

const claim = (kind) =>
  call("server", "app_sales_claim_email", { target: again.id, kind });
const confirmed = await claim("confirmed");
check(
  "first confirmation says booked, once",
  [confirmed?.kind, await claim("confirmed")],
  ["booked", null],
);
await call(OWNER, "app_sales_reschedule", {
  target: again.id,
  ...slot(at(5, 14)),
  reason: null,
});
const movedClaim = await claim("confirmed");
check("after a move it says moved", movedClaim?.kind, "moved");
await call("server", "app_sales_unclaim_email", {
  target: again.id,
  kind: "confirmed",
  before: movedClaim.before,
});
check(
  "a failed send can be claimed again",
  (await claim("confirmed"))?.kind,
  "moved",
);
check(
  "not on Google is told once per time",
  [(await claim("failed"))?.kind, await claim("failed")],
  ["failed", null],
);
check(
  "people cannot claim emails",
  (await refused(OWNER, "app_sales_claim_email", {
    target: again.id,
    kind: "confirmed",
  })) !== "allowed",
  true,
);
await call(SELLER, "app_sales_cancel", { target: again.id, reason: null });
check("nothing to confirm once cancelled", await claim("confirmed"), null);

console.log("\n19. Cancelling puts the stage back");
const rita = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Rita", linkedinUrl: "" },
});
await call(SELLER, "app_sales_move", {
  target: rita,
  to_stage: "replied",
  fields: {},
});
const ritaMeeting = await call(SELLER, "app_sales_book", {
  target: rita,
  person: { fullName: "Rita" },
  ...slot(at(5, 15)),
});
check("booking moves to Meeting", await stageOf(rita), "meeting_booked");
await call(SELLER, "app_sales_cancel", { target: ritaMeeting.id });
check("cancel puts Replied back", await stageOf(rita), "replied");
const sam = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Sam", linkedinUrl: "" },
});
const samMeeting = await call(SELLER, "app_sales_book", {
  target: sam,
  person: { fullName: "Sam" },
  ...slot(at(5, 16)),
});
await call("server", "app_sales_changed_in_google", {
  target: samMeeting.id,
  slot_start: null,
  slot_end: null,
});
check("deleted in Google puts Sourced back", await stageOf(sam), "sourced");
check(
  "already at Meeting before booking stays there",
  await stageOf(mia),
  "meeting_booked",
);

console.log("\n20. Marking meetings done");
check(
  "a cancelled meeting cannot be marked done",
  (await refused(SELLER, "app_sales_finish_meeting", {
    target: ritaMeeting.id,
  })) !== "allowed",
  true,
);
check(
  "a cancelled meeting takes no transcript",
  (await refused(SELLER, "app_sales_save_transcript", {
    target: ritaMeeting.id,
    transcript: doc("x"),
  })) !== "allowed",
  true,
);
check(
  "no sales access, no transcript",
  (await refused(MEMBER, "app_sales_save_transcript", {
    target: bob.id,
    transcript: doc("x"),
  })) !== "allowed",
  true,
);
await call(OWNER, "app_sales_finish_meeting", { target: bob.id });
check(
  "no show, then they joined after all",
  [
    (await call(SELLER, "app_sales_meeting", { target: bob.id })).meeting
      .status,
    await stageOf(bob.personId),
  ],
  ["done", "meeting_done"],
);
const kai = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Kai", linkedinUrl: "" },
});
const kaiMeeting = await call(SELLER, "app_sales_book", {
  target: kai,
  person: { fullName: "Kai" },
  ...slot(at(6, 15)),
});
await db.query(
  "update public.app_sales_meetings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = $1",
  [kaiMeeting.id],
);
const kaiStatus = async (user) => {
  await call(user, "app_sales_move", {
    target: kai,
    to_stage: "proposal_sent",
    fields: {},
  });
  return (await call(SELLER, "app_sales_meeting", { target: kaiMeeting.id }))
    .meeting.status;
};
check(
  "moving past the meeting marks it done, only when the host does it",
  [await kaiStatus(SELLER), await kaiStatus(OWNER)],
  ["booked", "done"],
);
const lou = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Lou", linkedinUrl: "" },
});
const louMeeting = await call(SELLER, "app_sales_book", {
  target: lou,
  person: { fullName: "Lou" },
  ...slot(at(6, 16)),
});
await call(SELLER, "app_sales_move", {
  target: lou,
  to_stage: "won",
  fields: {},
});
check(
  "a meeting still to come stays booked",
  (await call(SELLER, "app_sales_meeting", { target: louMeeting.id })).meeting
    .status,
  "booked",
);
await call(OWNER, "app_sales_save_step", {
  target: null,
  person_id: kai,
  meeting_id: kaiMeeting.id,
  title: "x".repeat(300),
  side: "ours",
  owner_id: SELLER,
  due_on: null,
});
await call(OWNER, "app_sales_save_step", {
  target: null,
  person_id: kai,
  meeting_id: kaiMeeting.id,
  title: "Send the contract back",
  side: "theirs",
  owner_id: SELLER,
  due_on: await day(2),
});
const kaiSteps = (
  await call(SELLER, "app_sales_meeting", { target: kaiMeeting.id })
).steps;
const long = kaiSteps.find((item) => item.title.length === 300);
const theirs = kaiSteps.find((item) => item.side === "theirs");
check("theirs has no owner", theirs.ownerId, null);
check(
  "the person picked is told",
  Number(
    (
      await db.query(
        "select count(*) as n from public.app_notifications where profile_id = $1 and title = $2",
        [SELLER, "x".repeat(160)],
      )
    ).rows[0].n,
  ),
  1,
);
await call(SELLER, "app_sales_tick_step", { target: long.id, done: true });
check(
  "a long action item can be ticked",
  (
    await call(SELLER, "app_sales_meeting", { target: kaiMeeting.id })
  ).steps.find((item) => item.id === long.id).doneAt !== null,
  true,
);
await call(SELLER, "app_sales_tick_step", { target: long.id, done: false });
const todaySteps = (await call(SELLER, "app_sales_today", {})).steps;
check(
  "Today shows action items with no date",
  todaySteps.some((item) => item.id === long.id),
  true,
);
check(
  "an edit can clear the date",
  await (async () => {
    await call(SELLER, "app_sales_save_step", {
      target: theirs.id,
      person_id: kai,
      meeting_id: kaiMeeting.id,
      title: theirs.title,
      side: "theirs",
      owner_id: null,
      due_on: null,
    });
    return (
      await call(SELLER, "app_sales_meeting", { target: kaiMeeting.id })
    ).steps.find((item) => item.id === theirs.id).dueOn;
  })(),
  null,
);

console.log("\n21. Bell");
const bell = async (user) =>
  (
    await db.query(
      "select title from public.app_notifications where profile_id = $1 order by created_at desc, id",
      [user],
    )
  ).rows.map((row) => row.title);
const nia = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Nia", linkedinUrl: "" },
});
const niaMeeting = await call(SELLER, "app_sales_book", {
  target: nia,
  person: { fullName: "Nia" },
  ...slot(at(7, 15)),
});
check(
  "a booking reaches the host",
  (await bell(OWNER)).includes("Meeting booked with Nia"),
  true,
);
check(
  "not the person who booked it",
  (await bell(SELLER)).includes("Meeting booked with Nia"),
  false,
);
check(
  "no sales access, no sales news",
  (await bell(MEMBER)).includes("Meeting booked with Nia"),
  false,
);
await call(OWNER, "app_sales_cancel", { target: niaMeeting.id });
check(
  "a cancel by someone else reaches the booker",
  (await bell(SELLER)).includes("Meeting with Nia cancelled"),
  true,
);
check(
  "not the one who cancelled",
  (await bell(OWNER)).includes("Meeting with Nia cancelled"),
  false,
);

console.log("\n22. Archived campaigns stay out of the way");
await call(SELLER, "app_sales_save_campaign", {
  target: null,
  payload: { name: "Old test" },
});
const oldCampaign = (await call(SELLER, "app_sales_campaign_list")).find(
  (item) => item.name === "Old test",
).id;
const ola = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Ola Archived", linkedinUrl: "" },
});
await db.query(
  "update public.app_sales_people set campaign_id = $1, next_message_on = private.sales_today() where id = $2",
  [oldCampaign, ola],
);
const onBoard = async () =>
  JSON.stringify(await call(SELLER, "app_sales_board")).includes(
    "Ola Archived",
  );
const onToday = async () =>
  JSON.stringify(await call(SELLER, "app_sales_today", {})).includes(
    "Ola Archived",
  );
check(
  "shown while the campaign is open",
  [await onBoard(), await onToday()],
  [true, true],
);
await call(SELLER, "app_sales_archive_setup", {
  what: "campaign",
  target: oldCampaign,
  archived: true,
});
check(
  "gone from Pipeline and Today once archived",
  [await onBoard(), await onToday()],
  [false, false],
);
check(
  "still on its own campaign page",
  (
    await call(SELLER, "app_sales_leads", {
      filters: JSON.stringify({ campaign: oldCampaign }),
    })
  ).rows.map((row) => row.fullName),
  ["Ola Archived"],
);
check(
  "search still finds it",
  (
    await call(SELLER, "app_sales_leads", {
      filters: JSON.stringify({ search: "Ola Arch" }),
    })
  ).rows.map((row) => row.fullName),
  ["Ola Archived"],
);

console.log("\n23. A booked lead keeps a campaign");
await call(SELLER, "app_sales_save_campaign", {
  target: null,
  payload: { name: "Walk ins" },
});
const walkIns = (await call(SELLER, "app_sales_campaign_list")).find(
  (item) => item.name === "Walk ins",
).id;
const rafi = await call(SELLER, "app_sales_book", {
  target: null,
  person: { fullName: "Rafi New", linkedinUrl: "", campaignId: walkIns },
  ...slot(at(8, 15)),
});
check(
  "a new person booked from the calendar lands in the picked campaign",
  (
    await call(SELLER, "app_sales_leads", {
      filters: JSON.stringify({ campaign: walkIns }),
    })
  ).rows.map((row) => row.fullName),
  ["Rafi New"],
);
await call(SELLER, "app_sales_save_person", {
  target: rafi.personId,
  payload: { campaignId: starCampaign },
});
check(
  "editing the lead moves it to another campaign",
  (await call(SELLER, "app_sales_person", { target: rafi.personId })).person
    .campaignId,
  starCampaign,
);

console.log("\n24. Share link for the notes before a meeting");
const shareMeeting = rafi.id;
check(
  "someone outside sales cannot make a share link",
  /sales/i.test(
    await refused(MEMBER, "app_sales_share_brief", {
      target: shareMeeting,
      turn_on: true,
    }),
  ),
  true,
);
const shareToken = await call(SELLER, "app_sales_share_brief", {
  target: shareMeeting,
  turn_on: true,
});
check(
  "the link code is long and random",
  /^[0-9a-f]{64}$/.test(shareToken),
  true,
);
check(
  "asking again gives the same link",
  await call(OWNER, "app_sales_share_brief", {
    target: shareMeeting,
    turn_on: true,
  }),
  shareToken,
);
check(
  "the meeting page knows the link",
  (await call(SELLER, "app_sales_meeting", { target: shareMeeting })).meeting
    .shareToken,
  shareToken,
);
const shared = await call("server", "app_sales_shared_brief", {
  token: shareToken,
});
check(
  "the shared page gets the meeting and its notes",
  [shared.name, typeof shared.startsAt, Array.isArray(shared.brief?.content)],
  ["Rafi New", "string", true],
);
check(
  "the shared page gets no private fields",
  ["email", "notes", "transcript", "shareToken"].filter((key) => key in shared),
  [],
);
check(
  "a wrong code finds nothing",
  await call("server", "app_sales_shared_brief", { token: "0".repeat(64) }),
  null,
);
check(
  "visitors cannot read shared notes straight from the database",
  /permission denied/.test(
    await refused(null, "app_sales_shared_brief", { token: shareToken }),
  ),
  true,
);
check(
  "signed in people cannot read them that way either",
  /permission denied/.test(
    await refused(SELLER, "app_sales_shared_brief", { token: shareToken }),
  ),
  true,
);
check(
  "turning the link off",
  await call(SELLER, "app_sales_share_brief", {
    target: shareMeeting,
    turn_on: false,
  }),
  null,
);
check(
  "the old link stops working",
  await call("server", "app_sales_shared_brief", { token: shareToken }),
  null,
);
const reshared = await call(SELLER, "app_sales_share_brief", {
  target: shareMeeting,
  turn_on: true,
});
check("sharing again makes a new link", reshared !== shareToken, true);

console.log("\n25. Share link for a lead's notes");
const shareLead = rafi.personId;
await call(SELLER, "app_sales_save_notes", {
  target: shareLead,
  notes: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Wants a driver app" }],
      },
    ],
  },
});
check(
  "someone outside sales cannot share a lead",
  /sales/i.test(
    await refused(MEMBER, "app_sales_share_notes", {
      target: shareLead,
      turn_on: true,
    }),
  ),
  true,
);
const notesToken = await call(SELLER, "app_sales_share_notes", {
  target: shareLead,
  turn_on: true,
});
check(
  "the lead link code is long and random",
  /^[0-9a-f]{64}$/.test(notesToken),
  true,
);
check("the lead link is not the meeting link", notesToken !== reshared, true);
check(
  "asking again gives the same lead link",
  await call(OWNER, "app_sales_share_notes", {
    target: shareLead,
    turn_on: true,
  }),
  notesToken,
);
check(
  "the lead page knows the link",
  (await call(SELLER, "app_sales_person", { target: shareLead })).person
    .shareToken,
  notesToken,
);
const sharedLead = await call("server", "app_sales_shared_notes", {
  token: notesToken,
});
check(
  "the shared page gets the lead, the notes and the next meeting",
  [
    sharedLead.name,
    sharedLead.notes?.content?.[0]?.content?.[0]?.text,
    typeof sharedLead.meeting?.startsAt,
    typeof sharedLead.timezone,
  ],
  ["Rafi New", "Wants a driver app", "string", "string"],
);
check(
  "the shared lead page gets no private fields",
  ["email", "phone", "chatUrl", "shareToken", "background", "ownerId"].filter(
    (key) => key in sharedLead,
  ),
  [],
);
check(
  "a meeting code does not open a lead",
  await call("server", "app_sales_shared_notes", { token: reshared }),
  null,
);
check(
  "visitors cannot read a shared lead straight from the database",
  /permission denied/.test(
    await refused(null, "app_sales_shared_notes", { token: notesToken }),
  ),
  true,
);
check(
  "signed in people cannot read it that way either",
  /permission denied/.test(
    await refused(SELLER, "app_sales_shared_notes", { token: notesToken }),
  ),
  true,
);
check(
  "turning the lead link off",
  await call(SELLER, "app_sales_share_notes", {
    target: shareLead,
    turn_on: false,
  }),
  null,
);
check(
  "the old lead link stops working",
  await call("server", "app_sales_shared_notes", { token: notesToken }),
  null,
);
const leadAgain = await call(SELLER, "app_sales_share_notes", {
  target: shareLead,
  turn_on: true,
});
check(
  "sharing the lead again makes a new link",
  leadAgain !== notesToken,
  true,
);
await call(SELLER, "app_sales_cancel", { target: rafi.id });
await call(OWNER, "app_sales_remove_person", { target: shareLead });
check(
  "a removed lead's link stops working",
  await call("server", "app_sales_shared_notes", { token: leadAgain }),
  null,
);

console.log("\n26. Follow ups");
const newLead = (fullName) =>
  call(SELLER, "app_sales_save_person", {
    target: null,
    payload: { fullName, linkedinUrl: "" },
  });
const stepsOf = async (id) =>
  (await call(SELLER, "app_sales_person", { target: id })).steps;
const addStep = async (person_id, title, side = "ours") => {
  await call(SELLER, "app_sales_save_step", {
    target: null,
    person_id,
    meeting_id: null,
    title,
    side,
    owner_id: null,
    due_on: null,
  });
  return (await stepsOf(person_id)).find((item) => item.title === title);
};
const tick = (target, done = true) =>
  call(SELLER, "app_sales_tick_step", { target, done });
const openFollowUp = async (id, parent) =>
  (await stepsOf(id)).find(
    (item) =>
      item.kind === "follow_up" &&
      !item.doneAt &&
      (!parent || item.parentId === parent),
  );
const followUpsOf = async (id, parent) =>
  (await stepsOf(id))
    .filter((item) => item.parentId === parent)
    .map((item) => [item.number, Boolean(item.doneAt)])
    .sort((a, b) => a[0] - b[0]);

check(
  "starts with days 2, 7, 12 and 30",
  (await call(SELLER, "app_sales_options")).settings.followDays,
  [2, 7, 12, 30],
);
const robert = await newLead("Robert");
const proposal = await addStep(robert, "Send the proposal");
const follow1 = (await tick(proposal.id)).next;
check(
  "ticking an action item plans the first follow up",
  [follow1.title, follow1.kind, follow1.number, follow1.dueOn, follow1.ownerId],
  ["Follow up 1", "follow_up", 1, await day(2), SELLER],
);
check(
  "ticking it twice plans nothing more",
  (await tick(proposal.id)).next,
  null,
);
check(
  "it says which action item it belongs to",
  [follow1.parentId, follow1.parent],
  [proposal.id, "Send the proposal"],
);
const another = await addStep(robert, "Send the case study");
const other1 = (await tick(another.id)).next;
check(
  "each action item has its own follow ups",
  [other1.number, other1.parent, (await openFollowUp(robert, proposal.id)).id],
  [1, "Send the case study", follow1.id],
);
await tick(proposal.id, false);
check(
  "opening it again takes only its own follow up back",
  [
    (await openFollowUp(robert, proposal.id)) ?? null,
    (await openFollowUp(robert, another.id)).id,
  ],
  [null, other1.id],
);
const again1 = (await tick(proposal.id)).next;
await db.query(
  "update public.app_sales_steps set due_on = private.sales_today() where id = $1",
  [again1.id],
);
const follow2 = (await tick(again1.id)).next;
check(
  "the second comes on day 7, five days after the first",
  [follow2.number, follow2.dueOn],
  [2, await day(5)],
);
await db.query(
  "update public.app_sales_steps set due_on = private.sales_today() - 4 where id = $1",
  [follow2.id],
);
const follow3 = (await tick(follow2.id)).next;
check(
  "a late follow up pushes the next one back",
  [follow3.number, follow3.dueOn],
  [3, await day(5)],
);
await tick(follow2.id, false);
check(
  "opening a follow up again leaves just that one open",
  (await openFollowUp(robert, proposal.id)).id,
  follow2.id,
);
const last3 = (await tick(follow2.id)).next;
const last4 = (await tick(last3.id)).next;
const ended = await tick(last4.id);
check(
  "it ends after the last day",
  [last4.number, ended.next, ended.last],
  [4, null, true],
);

await tick(proposal.id, false);
check(
  "ticking it again after that repeats nothing",
  [(await tick(proposal.id)).next, await followUpsOf(robert, proposal.id)],
  [
    null,
    [
      [1, true],
      [2, true],
      [3, true],
      [4, true],
    ],
  ],
);
await tick(again1.id, false);
check(
  "nor does ticking an earlier follow up again",
  [
    (await tick(again1.id)).next,
    (await followUpsOf(robert, proposal.id)).length,
  ],
  [null, 4],
);
await tick(other1.id);
await tick(another.id, false);
await tick(another.id);
check(
  "unticked halfway, it goes on with the next one",
  await followUpsOf(robert, another.id),
  [
    [1, true],
    [2, false],
  ],
);
const renamed = await openFollowUp(robert, another.id);
await call(SELLER, "app_sales_save_step", {
  target: renamed.id,
  person_id: robert,
  meeting_id: null,
  title: "Ask if they read it",
  side: "ours",
  owner_id: SELLER,
  due_on: renamed.dueOn,
});
const named = await openFollowUp(robert, another.id);
check(
  "a follow up can have its own title and keeps its number",
  [named.title, named.number, named.kind, named.parent],
  ["Ask if they read it", 2, "follow_up", "Send the case study"],
);
await call(SELLER, "app_sales_remove_step", { target: another.id });
check(
  "deleting an action item takes its follow ups with it",
  [
    (await followUpsOf(robert, another.id)).length,
    (await followUpsOf(robert, proposal.id)).length,
  ],
  [0, 4],
);

const promised = await addStep(robert, "Send their numbers", "theirs");
check(
  "something they promised starts no follow ups",
  (await tick(promised.id)).next,
  null,
);

for (const stage of ["won", "lost", "nurture", "dormant"]) {
  const lead = await newLead(`Stop at ${stage}`);
  await tick((await addStep(lead, "Send the plan")).id);
  const before = Boolean(await openFollowUp(lead));
  await call(SELLER, "app_sales_move", {
    target: lead,
    to_stage: stage,
    fields: {},
  });
  check(
    `follow ups stop at ${stage}`,
    [before, Boolean(await openFollowUp(lead))],
    [true, false],
  );
  check(
    `none start at ${stage}`,
    (await tick((await addStep(lead, "One more thing")).id)).next,
    null,
  );
}

const january = await newLead("January");
await call(SELLER, "app_sales_save_step", {
  target: null,
  person_id: january,
  meeting_id: null,
  title: "Contact me in January",
  side: "ours",
  owner_id: null,
  due_on: await day(3),
});
const dated = (await stepsOf(january))[0];
check(
  "an action item can have a date from the start",
  [dated.kind, dated.title, dated.dueOn, dated.ownerId, dated.parentId],
  ["task", "Contact me in January", await day(3), SELLER, null],
);
check(
  "the separate reminder is gone",
  /does not exist/.test(
    await refused(SELLER, "app_sales_remind", {
      person_id: january,
      on_date: await day(1),
    }),
  ),
  true,
);
await call(SELLER, "app_sales_move", {
  target: january,
  to_stage: "nurture",
  fields: {},
});
const monthOf = async (from, to) =>
  (
    await call(SELLER, "app_sales_calendar", {
      from_at: at(from, 0).toISOString(),
      to_at: at(to, 0).toISOString(),
    })
  ).steps.map((item) => item.id);
check(
  "the calendar shows it, also when the lead is parked",
  (await monthOf(-1, 10)).includes(dated.id),
  true,
);
check("not in another week", (await monthOf(20, 27)).includes(dated.id), false);
check(
  "Today shows it to the person who added it",
  (await call(SELLER, "app_sales_today", {})).steps.some(
    (item) => item.id === dated.id,
  ),
  true,
);
check(
  "once done it leaves the calendar, and a parked lead gets no follow ups",
  [(await tick(dated.id)).next, (await monthOf(-1, 10)).includes(dated.id)],
  [null, false],
);

await call(SELLER, "app_sales_save_follow_days", { days: [10, 3, 3] });
check(
  "the days can be changed, sorted and without doubles",
  (await call(SELLER, "app_sales_options")).settings.followDays,
  [3, 10],
);
const changedDays = await newLead("Changed days");
const firstChanged = (
  await tick((await addStep(changedDays, "Send the offer")).id)
).next;
check("the new days are used", firstChanged.dueOn, await day(3));
check(
  "a day has to make sense",
  await refused(SELLER, "app_sales_save_follow_days", { days: [0] }),
  "Use days between 1 and 365.",
);
check(
  "no sales access, no changing the days",
  (await refused(MEMBER, "app_sales_save_follow_days", { days: [1] })) !==
    "allowed",
  true,
);
await call(SELLER, "app_sales_save_follow_days", { days: [] });
check(
  "no days means no follow ups",
  (await tick((await addStep(await newLead("No days"), "Send the price")).id))
    .next,
  null,
);
await db.query(
  "update public.app_sales_steps set due_on = private.sales_today() where id = $1",
  [firstChanged.id],
);
await db.query(
  "update public.app_sales_settings set digest_time = '00:00', digest_on = null",
);
const followDigest = (await call("server", "app_sales_reminders")).digest.find(
  (item) => item.name === "Seller",
);
check(
  "the daily email counts follow ups",
  [
    followDigest.followUps,
    followDigest.steps.some((item) => item.id === firstChanged.id),
  ],
  [1, true],
);

console.log("\n27. Phone notifications");
const SECOND = "d0f00000-0000-4000-8000-000000000004";
await db.query("select dev.add_account($1)", [
  JSON.stringify({
    id: SECOND,
    email: "second@gamma.test",
    password: "x",
    app_metadata: { role: "owner" },
    user_metadata: { full_name: "Second" },
  }),
]);
const KINDS = [
  "sales_meeting",
  "sales_meeting_soon",
  "sales_notes_due",
  "sales_step",
  "sales_follow_up",
];
const newLogin = async (user) =>
  (await db.query("select dev.open_session($1, 'test') as id", [user])).rows[0]
    .id;
const onDevice = (user, login, fn, args) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: user, role: "authenticated", session_id: login }),
    ]);
    await tx.exec("set local role authenticated");
    await tx.query(
      `select public.${fn}(${Object.keys(args)
        .map((name, i) => `${name} => $${i + 1}`)
        .join(", ")})`,
      Object.values(args),
    );
  });
const saveDevice = (user, login, name) =>
  onDevice(user, login, "app_push_save", {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    p256dh: "key",
    auth: "auth",
  });
const sentNow = async () =>
  (await call("server", "app_push_claim", { kinds: KINDS })).map((item) => [
    item.title,
    item.devices.map((device) => device.endpoint.split("/").pop()).sort(),
  ]);
const devicesOf = async (user) =>
  (await call("server", "app_push_devices_of", { target: user })).length;

const hostLogin = await newLogin(OWNER);
const sellerLogin = await newLogin(SELLER);
const secondLogin = await newLogin(SECOND);
await saveDevice(OWNER, hostLogin, "host-phone");
await saveDevice(SELLER, sellerLogin, "seller-phone");
await saveDevice(SECOND, secondLogin, "second-phone");
await sentNow();

await saveDevice(SECOND, secondLogin, "second-phone-again");
check(
  "the same browser saved twice counts once, so nothing arrives twice",
  await devicesOf(SECOND),
  1,
);
await saveDevice(SECOND, secondLogin, "second-phone");

const secondLaptop = await newLogin(SECOND);
await saveDevice(SECOND, secondLaptop, "second-laptop");
const quiet = async (login) =>
  (
    await call("server", "app_push_quiet", { target: SECOND, login })
  ).devices.map((device) => device.endpoint.split("/").pop());
check("read on the laptop, only the phone is told", await quiet(secondLaptop), [
  "second-phone",
]);
for (let i = 0; i < 5; i += 1) await quiet(secondLaptop);
check("at most six times a day", await quiet(secondLaptop), []);
await db.query("delete from public.app_push_devices where session_id = $1", [
  secondLaptop,
]);

check(
  "nobody can read the devices or take the messages",
  [
    /permission denied/.test(
      await refused(SELLER, "app_push_claim", { kinds: KINDS }),
    ),
    /permission denied/.test(
      await refused(SELLER, "app_push_devices_of", { target: OWNER }),
    ),
    /permission denied/.test(
      await refused(null, "app_push_save", {
        endpoint: "https://fcm.googleapis.com/x",
        p256dh: "a",
        auth: "b",
      }),
    ),
  ],
  [true, true, true],
);
check(
  "a device needs a login",
  await refused(SELLER, "app_push_save", {
    endpoint: "https://fcm.googleapis.com/x",
    p256dh: "a",
    auth: "b",
  }),
  "Sign in first.",
);

const zoe = await newLead("Zoe");
const zoeMeeting = await call(SELLER, "app_sales_book", {
  target: zoe,
  person: { fullName: "Zoe" },
  ...slot(at(9, 14)),
});
check("a booking goes to the host's phone only", await sentNow(), [
  ["Meeting booked with Zoe", ["host-phone"]],
]);
check("never sent twice", await sentNow(), []);

await saveDevice(OWNER, await newLogin(OWNER), "host-laptop");
const missedBy = async (title, device) =>
  call("server", "app_push_retry", {
    missed: JSON.stringify(
      (
        await db.query(
          `select n.id as news, d.id as device
           from public.app_notifications n join public.app_push_devices d on d.profile_id = n.profile_id
           where n.title = $1 and d.endpoint like '%/' || $2`,
          [title, device],
        )
      ).rows,
    ),
  });
await missedBy("Meeting booked with Zoe", "host-phone");
check(
  "a message that failed goes again, only to the device that missed it",
  [await sentNow(), await sentNow()],
  [[["Meeting booked with Zoe", ["host-phone"]]], []],
);
await missedBy("Meeting booked with Zoe", "host-phone");
await db.query(
  "update public.app_notifications set read_at = now() where title = 'Meeting booked with Zoe'",
);
check("unless it was read in the meantime", await sentNow(), []);
check(
  "nobody else can ask for it again",
  /permission denied/.test(
    await refused(SELLER, "app_push_retry", { missed: "[]" }),
  ),
  true,
);
await db.query(
  "delete from public.app_push_devices where endpoint like '%/host-laptop'",
);
await call(OWNER, "app_sales_reschedule", {
  target: zoeMeeting.id,
  ...slot(at(9, 16)),
});
check("a move by the host goes to who booked it", await sentNow(), [
  ["Meeting with Zoe moved", ["seller-phone"]],
]);
await call(SECOND, "app_sales_reschedule", {
  target: zoeMeeting.id,
  ...slot(at(9, 17)),
});
check(
  "a move by someone else reaches the host and the booker",
  (await sentNow()).map(([, devices]) => devices[0]).sort(),
  ["host-phone", "seller-phone"],
);
await db.query(
  "update public.app_sales_meetings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = $1",
  [zoeMeeting.id],
);
const asked = async () => {
  const { results } = await call("server", "app_sales_reminders");
  const mails = results.filter((item) => item.name === "Zoe").length;
  const { rows } = await db.query(
    "select count(*)::int as n from public.app_notifications where profile_id = $1 and kind = 'sales_notes_due' and href like '%' || $2 || '%'",
    [OWNER, zoeMeeting.id],
  );
  return [rows[0].n, mails];
};
check(
  "asked once at the end",
  [await asked(), await asked()],
  [
    [1, 0],
    [1, 0],
  ],
);
await db.query(
  "update public.app_sales_meetings set told_hour_at = null, starts_at = now() - interval '27 hours', ends_at = now() - interval '26 hours' where id = $1",
  [zoeMeeting.id],
);
check(
  "and the next morning, by email too, then no more",
  [await asked(), await asked()],
  [[2, 1], [2, 1].map((n, i) => (i ? 0 : n))],
);
await sentNow();
await call(OWNER, "app_sales_finish_meeting", { target: zoeMeeting.id });
check("the booker hears when the meeting is marked done", await sentNow(), [
  ["Meeting with Zoe done", ["seller-phone"]],
]);

await db.query(
  "select private.deliver_notification(array[$1::uuid], 'week_planned', 'Old project news', null, '/projects')",
  [SELLER],
);
check("project news stays off phones", await sentNow(), []);
await db.query(
  "select private.deliver_notification(array[$1::uuid], 'sales_step', 'Too late', null, '/sales')",
  [SELLER],
);
await db.query(
  "update public.app_notifications set created_at = now() - interval '2 hours' where title = 'Too late'",
);
check("old news is not sent late", await sentNow(), []);

await db.query(
  "update public.app_sales_steps set archived_at = now() where archived_at is null",
);
await db.query("update public.app_sales_people set next_message_on = null");
const morning = async () => {
  await db.query(
    "update public.app_sales_settings set digest_time = '00:00', digest_on = null",
  );
  await call("server", "app_sales_reminders");
  return (await call("server", "app_push_claim", { kinds: KINDS }))
    .filter((item) => item.kind === "sales_follow_up")
    .map((item) => [item.title, item.body, item.href.split("/").length]);
};
await call(SELLER, "app_sales_save_follow_days", { days: [2, 7] });
const oneStep = await addStep(zoe, "Send the offer");
await tick(oneStep.id);
await db.query(
  "update public.app_sales_steps set due_on = private.sales_today() where for_step = $1",
  [oneStep.id],
);
check("one follow up is named and opens the lead", await morning(), [
  ["Due today", "Zoe: Follow up 1 (Send the offer)", 4],
]);
for (const title of ["A", "B", "C", "D"]) {
  const made = await addStep(zoe, title);
  await db.query(
    "update public.app_sales_steps set due_on = private.sales_today() where id = $1",
    [made.id],
  );
}
const busy = await morning();
check(
  "more than one is one message that opens Today",
  [busy.length, busy[0][0], busy[0][1].split("\n").length, busy[0][2]],
  [1, "Today: 1 follow up, 4 action items", 5, 2],
);
check(
  "nothing due, nothing sent",
  [
    await (async () => {
      await db.query(
        "update public.app_sales_steps set archived_at = now() where archived_at is null",
      );
      return (await morning()).length;
    })(),
  ],
  [0],
);

const hostLaptop = await newLogin(OWNER);
const sellerLaptop = await newLogin(SELLER);
await saveDevice(OWNER, hostLaptop, "shared-laptop");
await saveDevice(SELLER, sellerLaptop, "shared-laptop");
check(
  "a shared browser belongs to whoever signed in last",
  [await devicesOf(OWNER), await devicesOf(SELLER)],
  [1, 2],
);
await onDevice(OWNER, hostLaptop, "app_push_remove", {
  endpoint: "https://fcm.googleapis.com/fcm/send/shared-laptop",
});
check("nobody can turn off someone else's", await devicesOf(SELLER), 2);
await db.query("select dev.close_session($1)", [sellerLaptop]);
check("signing out stops only that device", await devicesOf(SELLER), 1);
await db.query("select dev.close_session($1)", [sellerLogin]);
check("signing out everywhere stops them all", await devicesOf(SELLER), 0);

console.log("\n28. Remote jobs");
const posted = Math.floor(Date.now() / 1000) - 3600;
const himalayasJob = (title, countries, more = {}) => ({
  title,
  companyName: "Acme",
  locationRestrictions: countries,
  pubDate: posted,
  expiryDate: posted + 60 * 86_400,
  applicationLink: "https://himalayas.app/companies/acme/jobs/x?utm_source=api",
  guid: `https://himalayas.app/companies/acme/jobs/${title}`,
  ...more,
});
const placesOf = (jobs) => jobs.map((job) => [job.regions.join(), job.place]);
check(
  "only US, UK, EU and worldwide jobs are kept",
  placesOf(
    readHimalayas([
      himalayasJob("Software Engineer", ["United States"]),
      himalayasJob("Java Developer", ["Germany", "India"]),
      himalayasJob("React Developer", ["Spain", "United Kingdom", "Peru"]),
      himalayasJob("Python Developer", []),
      himalayasJob("Go Developer, backend", ["India"]),
      himalayasJob("Backend Engineer", ["Canada"]),
    ]),
  ),
  [
    ["us", "US"],
    ["eu", "Germany, India"],
    ["uk,eu", "UK, EU"],
    ["world", "Worldwide"],
  ],
);
check(
  "office jobs, other sites and other work are left out",
  readHimalayas([
    himalayasJob("Software Engineer (Hybrid)", ["United States"]),
    himalayasJob("Software Engineer", ["United States"], {
      description: "<p>This is a hybrid role in Boston.</p>",
    }),
    himalayasJob("Software Engineer", ["United States"], {
      applicationLink: "https://himalayas.app.evil.com/x",
    }),
    himalayasJob("Sales Engineer", ["United States"]),
    himalayasJob("Nurse", ["United States"]),
  ]).length,
  0,
);
const [himalayasOne] = readHimalayas([
  himalayasJob("Software Engineer", ["United States"]),
]);
check(
  "the apply link is never changed and old jobs leave after 30 days",
  [
    himalayasOne.url,
    Date.parse(himalayasOne.expiresAt) - Date.parse(himalayasOne.postedAt),
  ],
  [
    "https://himalayas.app/companies/acme/jobs/x?utm_source=api",
    30 * 86_400_000,
  ],
);
const wwrItem = (title, region, country = "", base = "") =>
  `<item><title>Acme &amp; Co: ${title}</title><region>${region}</region><country>${country}</country><description>&lt;p&gt;&lt;strong&gt;Headquarters:&lt;/strong&gt; ${base}&lt;br /&gt;</description><pubDate>${new Date(posted * 1000).toUTCString()}</pubDate><expires_at></expires_at><guid>https://weworkremotely.com/remote-jobs/${encodeURIComponent(title)}</guid><link>https://weworkremotely.com/remote-jobs/x?utm_source=rss&amp;utm_medium=feed</link></item>`;
const anywhere = "Anywhere in the World";
const fromWwr = readWeWorkRemotely(
  [
    wwrItem("Backend Engineer", anywhere, "🇲🇽 Mexico"),
    wwrItem(
      "Backend Engineer 2",
      anywhere,
      "🇨🇦 Canada and 🇺🇸 United States of America",
    ),
    wwrItem("Backend Engineer 3", anywhere, "", "Remote - Japan"),
    wwrItem("Backend Engineer 4", anywhere, "", "Remote - US"),
    wwrItem("Backend Engineer 5", anywhere, "", "New York, NY"),
    wwrItem("Backend Engineer 6", anywhere),
    wwrItem("Backend Engineer | Canada | Remote", anywhere),
    wwrItem("Backend Engineer (Remote - Turkey)", "EMEA Only"),
    wwrItem("Backend Engineer 7", "UK Only"),
    wwrItem("Backend Engineer 8", "Asia Only"),
  ].join(""),
);
check("We Work Remotely places are checked", placesOf(fromWwr), [
  ["us", "Canada, US"],
  ["us", "US"],
  ["us,world", "Worldwide"],
  ["world", "Worldwide"],
  ["uk", "UK"],
]);
check(
  "company and link are read from the feed",
  [fromWwr[0].company, fromWwr[0].url],
  [
    "Acme & Co",
    "https://weworkremotely.com/remote-jobs/x?utm_source=rss&utm_medium=feed",
  ],
);
const pressoItem = (title, place) =>
  `<item><title>${title}</title><link>https://jobspresso.co/job/x/</link><dc:creator><![CDATA[Kin<br>⚲&nbsp;${place}]]></dc:creator><pubDate>${new Date(posted * 1000).toUTCString()}</pubDate><guid isPermaLink="false">https://jobspresso.co/job/${title.length}/</guid></item>`;
check(
  "Jobspresso places",
  readJobspresso(
    pressoItem("Software Engineer &#038; Lead", "United States, Canada") +
      pressoItem("QA Engineer", "Worldwide") +
      pressoItem("Web Developer", "Asia-Pacific"),
  ).map((job) => [job.title, job.company, job.regions.join(), job.kind]),
  [
    ["Software Engineer & Lead", "Kin", "us", "software"],
    ["QA Engineer", "Kin", "world", "qa"],
  ],
);
check(
  "type comes from the title",
  [
    "Senior Full-Stack Engineer (React, Node)",
    "React Native Developer",
    "Frontend Engineer",
    "Senior AI Engineer",
    "Site Reliability Engineer",
    "Senior Product Designer",
    "C# Developer",
    "Business Developer",
    "AI Trainer, Python",
  ].map(jobKind),
  ["full", "mobile", "front", "ai", "devops", "design", "back", null, null],
);
check(
  "pay",
  [
    [70, 99, "hourly", "USD"],
    [45_000, null, "annual", "EUR"],
    [null, null, "annual", "USD"],
  ].map(([minSalary, maxSalary, salaryPeriod, currency]) =>
    payLabel({ minSalary, maxSalary, salaryPeriod, currency }),
  ),
  ["$70 to $99 an hour", "€45K a year", ""],
);
const googleJob = (title, more = {}) => ({
  job_title: title,
  employer_name: "Acme",
  job_apply_link: "https://dice.com/x",
  apply_options: [
    {
      apply_link:
        "https://uk.linkedin.com/jobs/view/7?utm_source=google_jobs_apply",
    },
    { apply_link: "https://www.indeed.com/viewjob?jk=9&utm_medium=organic" },
  ],
  job_is_remote: true,
  job_posted_at_timestamp: posted,
  job_country: "GB",
  job_salary_string: "90K\u2013120K a year",
  ...more,
});
check(
  "LinkedIn and Indeed jobs open on their own site",
  ["linkedin", "indeed", "wellfound"].map((source) =>
    readGoogle(source, [googleJob("Software Engineer")], "us").map((job) => [
      job.sourceId,
      job.url,
      job.place,
      job.pay,
    ]),
  ),
  [
    [
      [
        "https://uk.linkedin.com/jobs/view/7",
        "https://uk.linkedin.com/jobs/view/7?utm_source=google_jobs_apply",
        "UK",
        "90K to 120K a year",
      ],
    ],
    [
      [
        "https://www.indeed.com/viewjob?jk=9",
        "https://www.indeed.com/viewjob?jk=9&utm_medium=organic",
        "UK",
        "90K to 120K a year",
      ],
    ],
    [],
  ],
);
check(
  "office jobs, other countries and copied addresses are left out there too",
  readGoogle(
    "linkedin",
    [
      googleJob("Software Engineer", { job_is_remote: false }),
      googleJob("Software Engineer (Hybrid)"),
      googleJob("Software Engineer", { job_country: "IN" }),
      googleJob("Software Engineer, India"),
      googleJob("Software Engineer", {
        apply_options: [{ apply_link: "https://notlinkedin.com/jobs/view/7" }],
      }),
    ],
    "us",
  ).length,
  0,
);
check(
  "the title and the text say where the job really is",
  [
    ["Software Engineer, Remote worldwide"],
    ["Software Engineer, Remote (US)"],
    ["Software Engineer", "Perks:\n\u2022 Based in New Zealand with a visa"],
    ["Software Engineer", "You must be located in India."],
    ["Software Engineer", "Acme is a team based in Israel and the UK."],
    ["Unpaid Internship: Web Developer"],
  ].map(
    ([title, job_description]) =>
      readGoogle("linkedin", [googleJob(title, { job_description })], "gb")[0]
        ?.place ?? null,
  ),
  ["Worldwide", "US", null, null, "UK", null],
);
const asksIn = (from) =>
  Array.from({ length: 31 }, (_, day) =>
    KEYED_SOURCES.flatMap((source) => googleAsks(source, from + day)),
  ).flat();
check(
  "a month of searches fits the free plan",
  [asksIn(0).length <= 200, googleAsks("linkedin", 0)[0]],
  [
    true,
    {
      country: "us",
      query: "remote software engineer jobs linkedin",
    },
  ],
);
const ashbyJob = (title, location, country, more = {}) => ({
  title,
  location,
  address: { postalAddress: { addressCountry: country } },
  workplaceType: "Remote",
  isListed: true,
  publishedAt: new Date(posted * 1000).toISOString(),
  jobUrl: `https://jobs.ashbyhq.com/acme/${encodeURIComponent(title)}`,
  ...more,
});
const fromAshby = readHiringPage("ashby", "Acme", {
  jobs: [
    ashbyJob("Software Engineer", "Remote", "United States"),
    ashbyJob("Backend Engineer", "Berlin", "Germany"),
    ashbyJob("Frontend Engineer", "Europe", "Denmark"),
    ashbyJob("AI Engineer", "Remote - Global", null),
    ashbyJob("QA Engineer", "Remote", null),
    ashbyJob("Data Engineer", "India - Remote", "United States"),
    ashbyJob("DevOps Engineer", "Canada", "Canada"),
    ashbyJob("iOS Engineer", "New York", "USA", { workplaceType: "Hybrid" }),
    ashbyJob("Android Engineer", "New York", "USA", { isListed: false }),
    ashbyJob("Account Executive", "Remote", "United States"),
  ],
});
check("places on a company's own page are checked", placesOf(fromAshby), [
  ["us", "US"],
  ["eu", "Germany"],
  ["eu", "EU"],
  ["world", "Worldwide"],
]);
check(
  "a job the company takes down leaves in 2 days",
  Math.round((Date.parse(fromAshby[0].expiresAt) - Date.now()) / 86_400_000),
  2,
);
check(
  "Greenhouse and Lever pages",
  [
    readHiringPage("greenhouse", "Acme", {
      jobs: [
        ["Software Engineer", "Remote, UK"],
        ["Web Developer", "London - Hybrid; Toronto - Remote"],
        ["Backend Engineer", "Austin, TX"],
      ].map(([title, name]) => ({
        title,
        location: { name },
        first_published: new Date(posted * 1000).toISOString(),
        absolute_url: `http://acme.com/jobs?gh_jid=${title.length}`,
      })),
    }).map((job) => [job.url, job.place]),
    readHiringPage("lever", "Acme", [
      {
        text: "Software Engineer",
        categories: { location: "Remote" },
        country: "PL",
        workplaceType: "remote",
        createdAt: posted * 1000,
        hostedUrl: "https://jobs.lever.co/acme/1",
      },
    ]).map((job) => [job.url, job.place]),
  ],
  [
    [["https://acme.com/jobs?gh_jid=17", "UK"]],
    [["https://jobs.lever.co/acme/1", "Poland"]],
  ],
);
const ukFront = readJobFilters({ region: "uk", kind: "front", source: "x" });
check(
  "filters stay in the address",
  jobsLink(ukFront, 2),
  "/sales/jobs?region=uk&kind=front&page=2",
);
check(
  "the closed sites open a ready made search",
  otherBoards(ukFront).map(({ href }) => href.split("?")[0]),
  [
    "https://www.linkedin.com/jobs/search/",
    "https://uk.indeed.com/jobs",
    "https://wellfound.com/role/r/frontend-engineer",
    "https://www.ycombinator.com/jobs/role/software-engineer/remote",
  ],
);

const jobList = (filters = {}) =>
  call(SELLER, "app_sales_job_list", { filters });
const saveJobs = (board, jobs, more = {}) =>
  call("server", "app_sales_jobs_save", {
    board,
    jobs: JSON.stringify(jobs),
    ...more,
  });
const jobsDue = async (byHand = false, skip = []) =>
  (await call("server", "app_sales_jobs_due", { by_hand: byHand, skip }))
    .map((item) => item.source)
    .sort();
const waitMinutes = (minutes) =>
  db.query(
    "update public.app_sales_job_sources set started_at = started_at - make_interval(mins => $1::int), ok_at = ok_at - make_interval(mins => $1::int)",
    [minutes],
  );
const denied = async (user, fn, args) =>
  /permission denied/.test(await refused(user, fn, args));
check(
  "jobs need Sales access, and only the server can change them",
  [
    (await refused(MEMBER, "app_sales_job_list")) !== "allowed",
    await denied(null, "app_sales_job_list"),
    await denied(SELLER, "app_sales_jobs_due"),
    await denied(SELLER, "app_sales_jobs_to_check"),
    await denied(SELLER, "app_sales_jobs_closed", { targets: [] }),
    await denied(SELLER, "app_sales_jobs_save", {
      board: "himalayas",
      jobs: "[]",
    }),
  ],
  [true, true, true, true, true, true],
);
check(
  "two runs at once never read the same site",
  [
    await jobsDue(false, KEYED_SOURCES),
    await jobsDue(),
    await jobsDue(),
    await jobsDue(true),
  ],
  [
    ["himalayas", "jobspresso", "weworkremotely", "ycombinator"],
    ["indeed", "linkedin", "wellfound"],
    [],
    [],
  ],
);
const twoJobs = [
  himalayasOne,
  {
    ...himalayasOne,
    sourceId: "two",
    title: "QA Engineer",
    kind: "qa",
    regions: ["uk", "eu"],
  },
];
check(
  "jobs are added once",
  [
    await saveJobs("himalayas", twoJobs, { seen_to: himalayasOne.postedAt }),
    await saveJobs("himalayas", [...twoJobs, twoJobs[0]]),
  ],
  [2, 0],
);
await saveJobs("weworkremotely", [
  { ...himalayasOne, sourceId: "same job", title: "Software engineer" },
]);
await saveJobs("jobspresso", [], { problem: "Answered 500" });
const noDate = (day) =>
  readGoogle(
    "wellfound",
    [
      googleJob("Web Developer", {
        employer_name: "No Date",
        job_apply_link: "https://wellfound.com/jobs/1",
        job_posted_at_timestamp: null,
      }),
    ],
    "us",
    Date.now() - day * 86_400_000,
  );
await saveJobs("wellfound", noDate(3));
await saveJobs("wellfound", noDate(0));
check(
  "a job with no date keeps the day it was first seen",
  (await jobList({ source: "wellfound" })).rows.map((job) =>
    Math.round((Date.now() - Date.parse(job.postedAt)) / 86_400_000),
  ),
  [3],
);
await db.query("delete from public.app_sales_jobs where source = 'wellfound'");
await saveJobs("linkedin", [], { problem: "Answered 401" });
for (const board of ["ycombinator", "indeed", "wellfound"])
  await saveJobs(board, []);
const listed = await jobList();
check(
  "the same job on two sites is listed once",
  [listed.total, listed.rows.length],
  [2, 2],
);
check(
  "a site that did not answer is named",
  listed.boards.map((board) => [
    board.source,
    Boolean(board.okAt),
    board.problem,
  ]),
  [
    ["himalayas", true, null],
    ["indeed", true, null],
    ["jobspresso", false, "Answered 500"],
    ["linkedin", false, "Answered 401"],
    ["wellfound", true, null],
    ["weworkremotely", true, null],
    ["ycombinator", true, null],
  ],
);
check(
  "job filters",
  [
    (await jobList({ region: "eu" })).total,
    (await jobList({ region: "world" })).total,
    (await jobList({ kind: "qa", region: "uk" })).total,
    (await jobList({ search: "ACME" })).total,
    (await jobList({ search: "100%" })).total,
    (await jobList({ source: "weworkremotely" })).total,
  ],
  [1, 0, 1, 2, 0, 1],
);
await waitMinutes(15);
check("a failed site is tried again first", await jobsDue(), ["jobspresso"]);
await saveJobs("jobspresso", []);
await waitMinutes(60);
check("each site has its own pace", await jobsDue(), [
  "himalayas",
  "jobspresso",
]);
await waitMinutes(15);
check(
  "Check now never spends paid searches, unless the last try failed",
  await jobsDue(true),
  ["himalayas", "jobspresso", "linkedin", "weworkremotely", "ycombinator"],
);
await waitMinutes(1440);
check(
  "the paid ones run once a day",
  (await jobsDue()).filter((source) => KEYED_SOURCES.includes(source)),
  ["indeed", "linkedin", "wellfound"],
);
await db.query(
  "update public.app_sales_jobs set checked_at = now() - interval '1 day'",
);
const toCheck = await call("server", "app_sales_jobs_to_check", { take: 30 });
check(
  "open jobs are checked again, once",
  [
    toCheck.length,
    (await call("server", "app_sales_jobs_to_check", { take: 30 })).length,
  ],
  [2, 0],
);
await call("server", "app_sales_jobs_closed", {
  targets: toCheck
    .filter((item) => item.sourceId === "two")
    .map((item) => item.id),
});
check("a closed job is gone", (await jobList({ kind: "qa" })).total, 0);
await db.query("update public.app_sales_jobs set expires_at = now()");
check("an expired job is hidden", (await jobList()).total, 0);
await saveJobs("jobspresso", []);
check(
  "and then deleted",
  (await db.query("select count(*)::int as left from public.app_sales_jobs"))
    .rows[0].left,
  0,
);

console.log("\n29. Linking a Google Calendar booking to a lead");
const lina = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Lina", linkedinUrl: "" },
});
await call(SELLER, "app_sales_move", {
  target: lina,
  to_stage: "replied",
  fields: {},
});
const event = (id, start) => ({
  eventId: id,
  startsAt: slot(start).slot_start,
  endsAt: slot(start).slot_end,
  link: "https://calendar.google.com/event?eid=x",
  meetUrl: "https://meet.google.com/abc-defg-hij",
});
const linaMeeting = await call(SELLER, "app_sales_link_event", {
  target: lina,
  payload: event("googlemadeit123", at(6, 10)),
});
check(
  "a linked meeting keeps the Google event",
  [
    linaMeeting.linked,
    linaMeeting.googleEventId,
    linaMeeting.status,
    linaMeeting.syncState,
  ],
  [true, "googlemadeit123", "booked", "synced"],
);
check("linking moves to Meeting", await stageOf(lina), "meeting_booked");
check(
  "no confirmed email for a linked meeting",
  await call("server", "app_sales_claim_email", {
    target: linaMeeting.id,
    kind: "confirmed",
  }),
  null,
);
check(
  "the picker knows which lead an event is linked to",
  (
    await call(SELLER, "app_sales_linked_events", {
      ids: ["googlemadeit123", "other123"],
    })
  ).map((item) => [item.eventId, item.meetingId, item.personId, item.name]),
  [["googlemadeit123", linaMeeting.id, lina, "Lina"]],
);
const omar = await call(SELLER, "app_sales_save_person", {
  target: null,
  payload: { fullName: "Omar", linkedinUrl: "" },
});
check(
  "one event goes to one lead",
  await refused(SELLER, "app_sales_link_event", {
    target: omar,
    payload: event("googlemadeit123", at(6, 10)),
  }),
  "That event is already linked to Lina.",
);
check(
  "one upcoming meeting per lead",
  await refused(SELLER, "app_sales_link_event", {
    target: lina,
    payload: event("anotherevent1", at(7, 10)),
  }),
  "Lina already has a meeting booked.",
);
check(
  "a bad event id is refused",
  await refused(SELLER, "app_sales_link_event", {
    target: omar,
    payload: event("bad/id", at(7, 10)),
  }),
  "That event is no longer in Google Calendar.",
);
check(
  "people outside Sales cannot link",
  (await refused(MEMBER, "app_sales_link_event", {
    target: omar,
    payload: event("anotherevent1", at(7, 10)),
  })) !== "allowed",
  true,
);
const omarBooked = await call(SELLER, "app_sales_book", {
  target: omar,
  person: { fullName: "Omar" },
  ...slot(at(6, 12)),
});
check(
  "a meeting booked here cannot be unlinked",
  await refused(SELLER, "app_sales_unlink_event", { target: omarBooked.id }),
  "Only a meeting linked from Google Calendar can be unlinked.",
);
await call(SELLER, "app_sales_unlink_event", { target: linaMeeting.id });
check("unlink puts Replied back", await stageOf(lina), "replied");
check(
  "and the meeting is gone",
  (await call(OWNER, "app_sales_person", { target: lina })).meetings.length,
  0,
);

await db.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
