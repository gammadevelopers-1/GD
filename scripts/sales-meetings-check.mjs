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
const { eventScore } = await import("../lib/sales/event-match.ts");
const { meetingTitle } = await import("../lib/sales/meeting-title.ts");
const { FUNNEL_STAGES, STAGES } = await import("../lib/sales/stages.ts");
const { nextStep } = await import("../lib/sales/next.ts");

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

console.log("\n1. Matching events to a lead");
const lead = { fullName: "Tom Reed", company: "Blue Harbor Ltd", email: null };
const found = (title, guests = [], who = lead) =>
  eventScore(who, { title, guests }) > 0;
check("company in the title", found("GD x Blue Harbor"), true);
check("company written as one word", found("GDxBlueharbor"), true);
check("company in a guest email", found("Call", ["info@blueharbor.com"]), true);
check("first name in the title", found("Tom and Gamma Developers"), true);
check("another booking", found("Intro call with Gamma Developers"), false);
check("a birthday", found("Sana's birthday"), false);
check(
  "our own words are not a match",
  found("Gamma Developers meeting", [], {
    fullName: "",
    company: "Gamma Group",
    email: null,
  }),
  false,
);
check(
  "the email wins over the name",
  eventScore(
    { ...lead, email: "tom@blueharbor.com" },
    { title: "Call", guests: ["Tom@BlueHarbor.com"] },
  ) > eventScore(lead, { title: "GD x Blue Harbor" }),
  true,
);
check(
  "an accent does not matter",
  found("GD x Cafe Munoz", [], {
    fullName: "",
    company: "Café Muñoz",
    email: null,
  }),
  true,
);
check(
  "title from the company",
  meetingTitle(" Blue Harbor "),
  "GD x Blue Harbor",
);
check("no company, no title", meetingTitle("  "), "");
check(
  "Reschedule is a stage but not a step of the funnel",
  [STAGES.includes("reschedule"), FUNNEL_STAGES.includes("reschedule")],
  [true, false],
);
const next = nextStep({ stage: "reschedule", messageNumber: 0 }, null);
check("the next step is to reschedule", next.main, "rebook");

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
    const { rows } = await tx.query(
      `select public.${fn}(${names.map((name, i) => `${name} => $${i + 1}`).join(", ")}) as out`,
      names.map((name) => args[name]),
    );
    return rows[0].out;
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

await call(OWNER, "app_sales_set_access", {
  target: SELLER,
  can_use: true,
  can_setup: true,
  can_review: false,
});
await db.query("update public.app_sales_settings set host_id = $1", [OWNER]);

const at = (days, hour) => {
  const date = new Date(Date.now() + days * 86_400_000);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
};
const slot = (start) => ({
  slot_start: start.toISOString(),
  slot_end: new Date(start.getTime() + 30 * 60_000).toISOString(),
});
const event = (id, start, title = "") => ({
  eventId: id,
  title,
  startsAt: slot(start).slot_start,
  endsAt: slot(start).slot_end,
  link: "https://calendar.google.com/event?eid=x",
  meetUrl: "https://meet.google.com/abc-defg-hij",
});
const doc = (text) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const textOf = (saved) => saved.content[0].content[0].text;
const page = (id) => call(OWNER, "app_sales_person", { target: id });
const stageOf = async (id) => (await page(id)).person.stage;
const historyOf = async (id) =>
  (
    await db.query(
      "select kind, title from public.app_sales_events where person_id = $1",
      [id],
    )
  ).rows;
const starLines = async (id) =>
  (await historyOf(id)).filter((item) => item.kind === "star").length;
const told = async (user) =>
  (
    await db.query(
      "select title from public.app_notifications where profile_id = $1 order by created_at desc, id",
      [user],
    )
  ).rows.map((row) => row.title);
const ended = (id) =>
  db.query(
    "update public.app_sales_meetings set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = $1",
    [id],
  );

const campaignOf = async (name) => {
  const target = crypto.randomUUID();
  await call(SELLER, "app_sales_save_campaign", {
    target,
    payload: { name, profileName: "" },
  });
  return target;
};
const cars = await campaignOf("Cars");
const shops = await campaignOf("Shops");
const add = (fullName, campaignId = cars, more = {}) =>
  call(SELLER, "app_sales_save_person", {
    target: null,
    payload: { fullName, linkedinUrl: "", campaignId, ...more },
  });
const listed = async (campaign) =>
  (await call(SELLER, "app_sales_leads", { filters: { campaign } })).rows.map(
    (row) => row.fullName,
  );

console.log("\n2. A meeting stars the lead and puts it on top");
const first = await add("First");
const ali = await add("Ali");
const sara = await add("Sara");
await add("Last");
await call(SELLER, "app_sales_set_temperature", {
  target: ali,
  value: "warm",
});
await call(SELLER, "app_sales_set_star", { target: first, starred: true });
const aliMeeting = await call(SELLER, "app_sales_book", {
  target: ali,
  person: { fullName: "Ali", company: "Ali Cars" },
  title: "  GD x Ali Cars ",
  ...slot(at(3, 9)),
});
const aliPage = await page(ali);
check(
  "booking stars it, moves it to Meeting and leaves the temperature",
  [aliPage.person.starred, aliPage.person.stage, aliPage.person.temperature],
  [true, "meeting_booked", "warm"],
);
check("it goes above the older star", (await listed(cars)).slice(0, 2), [
  "Ali",
  "First",
]);
check("the title is kept", aliMeeting.title, "GD x Ali Cars");
check("the company is saved on the lead", aliPage.person.company, "Ali Cars");
const saraMeeting = await call(SELLER, "app_sales_link_event", {
  target: sara,
  payload: event("saraevent01", at(4, 9), "GD x Sara"),
});
check(
  "linking does the same",
  [
    (await page(sara)).person.starred,
    await stageOf(sara),
    (await listed(cars))[0],
    saraMeeting.title,
  ],
  [true, "meeting_booked", "Sara", "GD x Sara"],
);

console.log("\n3. Who starred and who unstarred");
await call(OWNER, "app_sales_set_star", { target: first, starred: false });
const firstPage = await page(first);
check(
  "the lead says who removed the star",
  [firstPage.person.starred, firstPage.person.starBy],
  [false, "Host"],
);
check("and so does the history", await starLines(first), 2);
await call(SELLER, "app_sales_bulk", {
  targets: [first],
  change: { kind: "star", value: "on" },
});
check(
  "starring many at once is written down too",
  [(await page(first)).person.starBy, await starLines(first)],
  ["Seller", 3],
);
await call(SELLER, "app_sales_set_star", { target: first, starred: true });
check("starring twice adds nothing", await starLines(first), 3);

console.log("\n4. The meeting did not happen");
check(
  "not before it starts",
  await refused(SELLER, "app_sales_no_show", { target: aliMeeting.id }),
  "The meeting has not started yet.",
);
await ended(aliMeeting.id);
await call(SELLER, "app_sales_set_star", { target: ali, starred: false });
await call(SELLER, "app_sales_no_show", { target: aliMeeting.id });
check(
  "the lead moves to Reschedule, with its star back and on top",
  [
    await stageOf(ali),
    (await page(ali)).person.starred,
    (await listed(cars))[0],
  ],
  ["reschedule", true, "Ali"],
);
check(
  "everyone in Sales is told, also the one who pressed it",
  [(await told(OWNER))[0], (await told(SELLER))[0]],
  ["Ali needs rescheduling", "Ali needs rescheduling"],
);
check("nobody else is", (await told(MEMBER)).length, 0);
check(
  "the campaign counts it",
  (await call(SELLER, "app_sales_campaign_list")).find(
    (item) => item.id === cars,
  ).reschedule,
  1,
);
const again = await call(SELLER, "app_sales_book", {
  target: ali,
  person: { fullName: "Ali", company: "Ali Cars" },
  title: "GD x Ali Cars",
  ...slot(at(5, 9)),
});
check(
  "a new time moves it back to Meeting",
  await stageOf(ali),
  "meeting_booked",
);
check(
  "the history says rescheduled",
  (await historyOf(ali)).some((item) =>
    item.title.startsWith("Meeting rescheduled to "),
  ),
  true,
);
check(
  "and so does the news",
  (await told(OWNER))[0],
  "Meeting with Ali rescheduled",
);
await call(SELLER, "app_sales_cancel", { target: again.id, reason: "" });
check(
  "cancelling it asks for a new time again",
  await stageOf(ali),
  "reschedule",
);

const hand = await add("Hand");
const handMeeting = await call(SELLER, "app_sales_book", {
  target: hand,
  person: { fullName: "Hand" },
  ...slot(at(6, 9)),
});
await ended(handMeeting.id);
await call(SELLER, "app_sales_move", {
  target: hand,
  to_stage: "reschedule",
  fields: {},
});
check(
  "picking Reschedule by hand marks the old meeting as missed",
  [await stageOf(hand), (await page(hand)).meetings[0].status],
  ["reschedule", "no_show"],
);

console.log("\n5. Unlinking, linking again and changing the lead");
await call(SELLER, "app_sales_save_brief", {
  target: saraMeeting.id,
  brief: doc("What to ask"),
});
await call(SELLER, "app_sales_save_transcript", {
  target: saraMeeting.id,
  transcript: doc("What was said"),
});
await call(SELLER, "app_sales_save_step", {
  target: null,
  person_id: sara,
  meeting_id: saraMeeting.id,
  title: "Send prices",
  side: "ours",
  owner_id: null,
  due_on: null,
});
await call(SELLER, "app_sales_unlink_event", { target: saraMeeting.id });
check("unlinked", (await page(sara)).meetings.length, 0);
check(
  "the event is free again",
  await call(SELLER, "app_sales_linked_events", { ids: ["saraevent01"] }),
  [],
);
const relinked = await call(SELLER, "app_sales_link_event", {
  target: sara,
  payload: event("saraevent01", at(4, 9), "GD x Sara"),
});
const back = await call(OWNER, "app_sales_meeting", { target: relinked.id });
check(
  "linking again brings the context, transcript and action items back",
  [
    textOf(back.meeting.brief),
    textOf(back.transcript),
    back.steps.map((item) => item.title),
  ],
  ["What to ask", "What was said", ["Send prices"]],
);
const nadia = await add("Nadia");
const moved = await call(SELLER, "app_sales_change_lead", {
  target: relinked.id,
  person: nadia,
});
check(
  "the event moves to the right lead",
  [
    moved.personId === nadia,
    await stageOf(nadia),
    (await page(nadia)).person.starred,
    (await page(sara)).meetings.length,
  ],
  [true, "meeting_booked", true, 0],
);
check(
  "a meeting booked here cannot change lead",
  await refused(SELLER, "app_sales_change_lead", {
    target: handMeeting.id,
    person: nadia,
  }),
  "Only a meeting linked from Google Calendar can move to another lead.",
);
check(
  "people outside Sales cannot change it",
  (await refused(MEMBER, "app_sales_change_lead", {
    target: moved.id,
    person: sara,
  })) !== "allowed",
  true,
);

console.log("\n6. Finding leads inside one campaign");
for (let n = 1; n <= 45; n += 1) await add(`Shop ${n}`, shops);
const find = (args) => call(SELLER, "app_sales_find", args);
const one = await find({ query: "", campaign: shops, skip: 0, take: 31 });
const two = await find({ query: "", campaign: shops, skip: 30, take: 31 });
check("pages of thirty", [one.length, two.length], [31, 15]);
check(
  "every lead shows once",
  new Set([...one.slice(0, 30), ...two].map((item) => item.id)).size,
  45,
);
check(
  "only that campaign",
  (await find({ query: "Ali", campaign: shops })).length,
  0,
);
check(
  "the top search still looks everywhere",
  (await find({ query: "Ali" }))[0].fullName,
  "Ali",
);

console.log("\n7. Two people writing the same notes");
const write = (user, text, seen) =>
  call(user, "app_sales_save_notes", { target: nadia, notes: doc(text), seen });
const start = (await page(nadia)).notesRev;
const mine = await write(SELLER, "Arrives Monday", start);
check(
  "saved with a new number",
  [mine.rev > start, mine.newer ?? null],
  [true, null],
);
const late = await write(OWNER, "An old copy", start);
check(
  "an old copy does not replace newer notes",
  [
    late.newer.by,
    late.newer.mine,
    textOf(late.newer.doc),
    textOf((await page(nadia)).notes),
  ],
  ["Seller", false, "Arrives Monday", "Arrives Monday"],
);
check(
  "after reading them it saves",
  [
    (await write(OWNER, "Both", late.rev)).newer ?? null,
    textOf((await page(nadia)).notes),
    (await page(nadia)).notesBy,
  ],
  [null, "Both", "Host"],
);
const briefRev = (await call(OWNER, "app_sales_meeting", { target: moved.id }))
  .meeting.briefRev;
await call(SELLER, "app_sales_save_brief", {
  target: moved.id,
  brief: doc("New context"),
  seen: briefRev,
});
check(
  "the same for the context",
  textOf(
    (
      await call(OWNER, "app_sales_save_brief", {
        target: moved.id,
        brief: doc("Old context"),
        seen: briefRev,
      })
    ).newer.doc,
  ),
  "New context",
);

console.log("\n8. Deleting a campaign and importing it again");
const temp = await campaignOf("Temp");
const file = [
  { fullName: "Worked", linkedinUrl: "https://www.linkedin.com/in/worked-on" },
  {
    fullName: "Untouched",
    linkedinUrl: "https://www.linkedin.com/in/untouched",
  },
];
const importInto = (campaignId) =>
  call(SELLER, "app_sales_import", {
    batch: crypto.randomUUID(),
    file_name: "leads.csv",
    defaults: { campaignId },
    people: JSON.stringify(file),
  });
await importInto(temp);
const worked = (await find({ query: "Worked", campaign: temp }))[0].id;
await call(SELLER, "app_sales_move", {
  target: worked,
  to_stage: "replied",
  fields: {},
});
await call(SELLER, "app_sales_set_star", { target: worked, starred: true });
await call(SELLER, "app_sales_save_notes", {
  target: worked,
  notes: doc("Very important"),
});
await call(SELLER, "app_sales_archive_setup", {
  what: "campaign",
  target: temp,
  archived: true,
});
await call(SELLER, "app_sales_delete_campaign", { target: temp });
check(
  "it is gone from every list",
  (await find({ query: "Worked" })).length +
    (await find({ query: "Untouched" })).length,
  0,
);
const fresh = await campaignOf("Temp again");
await importInto(fresh);
const returned = (await find({ query: "Worked", campaign: fresh }))[0];
check(
  "importing it again brings back stage, star and notes",
  [
    returned.id === worked,
    returned.stage,
    returned.starred,
    textOf((await page(worked)).notes),
  ],
  [true, "replied", true, "Very important"],
);
check(
  "a lead nobody worked on starts new",
  (await find({ query: "Untouched", campaign: fresh }))[0].stage,
  "sourced",
);

await db.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
