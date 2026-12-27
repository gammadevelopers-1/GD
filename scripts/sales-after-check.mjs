import { readFileSync } from "node:fs";

import { openPortalDb } from "./portal-local/database.mjs";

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

const { db } = await openPortalDb("memory://");
const id = (n) => `d0f00000-0000-4000-8000-00000000000${n}`;
const GHULAM = id(1);
const ABUBAKAR = id(2);
const ARSLAN = id(3);
const BILAL = id(4);
const STRANGER = id(5);
for (const [user, name, role] of [
  [GHULAM, "Ghulam", "owner"],
  [ABUBAKAR, "Abubakar", "owner"],
  [ARSLAN, "Arslan", "member"],
  [BILAL, "Bilal", "member"],
  [STRANGER, "Stranger", "member"],
])
  await db.query("select dev.add_account($1)", [
    JSON.stringify({
      id: user,
      email: `${name.toLowerCase()}@gamma.test`,
      password: "x",
      app_metadata: { role },
      user_metadata: { full_name: name },
    }),
  ]);
await db.query("update public.app_profiles set activated_at = now()");

async function call(user, fn, args = {}) {
  const role = user === "server" ? "service_role" : "authenticated";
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

const one = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.out;
for (const target of [ARSLAN, BILAL])
  await call(GHULAM, "app_sales_set_access", {
    target,
    can_use: true,
    can_setup: false,
    can_review: false,
  });
await db.query(
  "update public.app_sales_settings set host_id = $1, digest_time = '00:00', digest_on = private.sales_today()",
  [GHULAM],
);

const day = (days) =>
  one("select (private.sales_today() + $1::int)::text as out", [days]);
const TODAY = await day(0);
const doc = (text) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: text ? [{ type: "text", text }] : [] },
  ],
});
let hour = 0;
const newCampaign = async (name) => {
  const target = crypto.randomUUID();
  await call(GHULAM, "app_sales_save_campaign", { target, payload: { name } });
  return target;
};
const add = (user, fullName, campaignId, more = {}) =>
  call(user, "app_sales_save_person", {
    target: null,
    payload: { fullName, linkedinUrl: "", campaignId, ...more },
  });
const book = async (user, target) => {
  const start = new Date(Date.now() + 5 * 86_400_000);
  start.setUTCHours(1 + hour, 0, 0, 0);
  hour += 1;
  return call(user, "app_sales_book", {
    target,
    person: {},
    title: "GD x Test",
    slot_start: start.toISOString(),
    slot_end: new Date(start.getTime() + 1_800_000).toISOString(),
  });
};
const endedAgo = (meeting, ago) =>
  db.query(
    "update public.app_sales_meetings set starts_at = now() - $2::interval - interval '30 minutes', ends_at = now() - $2::interval, scheduled_at = now() - interval '9 days' where id = $1",
    [meeting, ago],
  );
const page = (user, target) => call(user, "app_sales_person", { target });
const open = async (target) =>
  (await page(GHULAM, target)).steps
    .filter((step) => !step.doneAt)
    .map((step) => [step.title, step.owner, step.dueOn]);
const bell = async (user) =>
  (
    await db.query(
      "select title from public.app_notifications where profile_id = $1 order by created_at desc, id desc",
      [user],
    )
  ).rows.map((row) => row.title);
const today = async (user, who = null) =>
  call(user, "app_sales_today", { who });
const list = (user, tab = "action", filters = {}) =>
  call(user, "app_sales_meeting_list", { tab, filters });
const names = (rows) => rows.map((row) => row.name ?? row.fullName).sort();
const result = (more = {}) => ({
  kind: "client",
  discussed: doc("They want a rental site"),
  needs: "A booking page",
  asked: [],
  temperature: "warm",
  next: { mode: "step", title: "Send a plan", ownerId: GHULAM, dueOn: TODAY },
  ...more,
});

console.log("\n1. Who sees what");
const cars = await newCampaign("Cars");
const hotels = await newCampaign("Hotels");
const omar = await add(ARSLAN, "Omar", cars);
const younis = await add(ARSLAN, "Younis", cars);
const bea = await add(BILAL, "Bea", cars);
const board = async (user, filters = {}) =>
  Object.values(await call(user, "app_sales_board", { filters }))
    .flatMap((column) => column.cards)
    .map((card) => card.fullName)
    .sort();
check(
  "a Super Admin sees all, a salesperson only their own",
  [await board(GHULAM), await board(ARSLAN), await board(BILAL)],
  [["Bea", "Omar", "Younis"], ["Omar", "Younis"], ["Bea"]],
);
check(
  "a salesperson cannot ask for more",
  [
    await board(BILAL, { owner: ARSLAN }),
    await board(BILAL, { me: ARSLAN, shared: [omar] }),
  ],
  [[], ["Bea"]],
);
check(
  "a Super Admin can look at one person",
  await board(GHULAM, { owner: BILAL }),
  ["Bea"],
);
const campaigns = async (user, who = null) =>
  (await call(user, "app_sales_campaign_list", { who }))
    .map((row) => [row.name, row.leads])
    .sort();
check(
  "campaigns count only your own leads, others stay hidden",
  [
    await campaigns(GHULAM),
    await campaigns(BILAL),
    await campaigns(GHULAM, ARSLAN),
  ],
  [
    [
      ["Cars", 3],
      ["Hotels", 0],
    ],
    [["Cars", 1]],
    [["Cars", 2]],
  ],
);
await call(GHULAM, "app_sales_set_members", {
  target: hotels,
  members: [BILAL, STRANGER],
});
check(
  "someone added to a campaign sees it, empty",
  [await campaigns(BILAL), await campaigns(ARSLAN)],
  [
    [
      ["Cars", 1],
      ["Hotels", 0],
    ],
    [["Cars", 2]],
  ],
);
check(
  "the pickers follow",
  (await call(ARSLAN, "app_sales_options")).campaigns.map((item) => item.name),
  ["Cars"],
);
check(
  "someone else's lead has no page",
  [await page(BILAL, omar), typeof (await page(ARSLAN, omar))],
  [null, "object"],
);
const OTHERS = "This lead is with someone else.";
for (const [fn, args] of [
  ["app_sales_move", { target: omar, to_stage: "replied", fields: {} }],
  ["app_sales_save_person", { target: omar, payload: { fullName: "X" } }],
  ["app_sales_save_notes", { target: omar, notes: doc("x") }],
  ["app_sales_notes", { target: omar }],
  ["app_sales_set_owner", { target: omar, new_owner: BILAL }],
  ["app_sales_set_temperature", { target: omar, value: "hot" }],
  ["app_sales_share_notes", { target: omar, turn_on: true }],
  ["app_sales_remind", { target: omar, who: BILAL, on_date: TODAY }],
  ["app_sales_set_next", { target: omar, next: { mode: "lost" } }],
])
  check(`not through ${fn}`, await refused(BILAL, fn, args), OTHERS);
check(
  "a bulk change skips them",
  await call(BILAL, "app_sales_bulk", {
    targets: [bea, omar],
    change: { kind: "stage", value: "connected" },
  }),
  { failed: 1, changed: 1, problem: OTHERS },
);
const files = (user, path) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: user, role: "authenticated" }),
    ]);
    await tx.exec("set local role authenticated");
    return (await tx.query("select private.sales_sees_file($1) as out", [path]))
      .rows[0].out;
  });
check(
  "files follow the lead",
  [
    await files(ARSLAN, `${omar}/a.pdf`),
    await files(BILAL, `${omar}/a.pdf`),
    await files(GHULAM, `${omar}/a.pdf`),
    await files(BILAL, "odd/a.pdf"),
  ],
  [true, false, true, false],
);

console.log("\n2. Partnership call: result, two things to send, check in");
const ahmed = await add(ARSLAN, "Ahmed", cars, {
  linkedinUrl: "https://www.linkedin.com/in/ahmed-p",
});
const call1 = await book(ARSLAN, ahmed);
check(
  "no result before it starts",
  await refused(GHULAM, "app_sales_save_result", {
    target: call1.id,
    payload: result(),
  }),
  "The meeting has not started yet.",
);
await endedAgo(call1.id, "1 minute");
check(
  "it waits under Needs action",
  (await list(GHULAM)).rows.map((row) => [row.name, row.needsNow]),
  [["Ahmed", "result"]],
);
const soon = (await call(ABUBAKAR, "app_sales_soon")).meetings;
check(
  "the question opens for every Super Admin, not for the booker",
  [
    soon.map((item) => [item.name, item.canFill]),
    (await call(ARSLAN, "app_sales_soon")).meetings.length,
  ],
  [[["Ahmed", true]], 0],
);
check(
  "the booker cannot say how it went",
  [
    await refused(ARSLAN, "app_sales_save_result", {
      target: call1.id,
      payload: result(),
    }),
    await refused(ARSLAN, "app_sales_finish_meeting", { target: call1.id }),
  ],
  [
    "Only who took the meeting or a Super Admin can add the result.",
    "Only who took the meeting or a Super Admin can mark it done.",
  ],
);
for (const [name, payload, message] of [
  ["needs words", { discussed: doc("") }, "Write what was discussed."],
  ["needs a type", { kind: "" }, "Pick client or partnership."],
  ["needs a temperature", { temperature: "" }, "Pick cold, warm or hot."],
  ["needs a next step", { next: null }, "Add the next step."],
  [
    "needs a date",
    { next: { mode: "step", title: "Call", ownerId: GHULAM } },
    "Pick a date for the next step.",
  ],
  [
    "needs a person from Sales",
    {
      next: { mode: "step", title: "Call", ownerId: STRANGER, dueOn: TODAY },
    },
    "Pick who does the next step.",
  ],
])
  check(
    `the form ${name}`,
    await refused(GHULAM, "app_sales_save_result", {
      target: call1.id,
      payload: result(payload),
    }),
    message,
  );
check(
  "a refused form changes nothing",
  (await page(GHULAM, ahmed)).meetings[0].status,
  "booked",
);
const partnership = result({
  kind: "partnership",
  asked: ["portfolio", "brochure"],
  sendTo: "Ahmed@Partner.test",
  temperature: "hot",
  videoUrl: "https://watch.kutshot.com/x",
  next: { mode: "step", title: "", ownerId: ARSLAN, dueOn: TODAY },
});
await call(GHULAM, "app_sales_save_result", {
  target: call1.id,
  payload: partnership,
});
const afterCall = await page(GHULAM, ahmed);
check(
  "the lead is Meeting done, hot, with an email",
  [
    afterCall.person.stage,
    afterCall.person.temperature,
    afterCall.person.email,
    afterCall.meetings[0].kind,
    afterCall.meetings[0].notes,
    afterCall.meetings[0].resultBy,
  ],
  [
    "meeting_done",
    "hot",
    "ahmed@partner.test",
    "partnership",
    "They want a rental site",
    "Ghulam",
  ],
);
check("one task for each thing", await open(ahmed), [
  ["Send portfolio", "Arslan", TODAY],
  ["Send brochure", "Arslan", TODAY],
]);
check(
  "the alert says who, what and where",
  (await bell(ARSLAN)).slice(0, 2).sort(),
  ["Ahmed needs the portfolio and brochure", "Meeting with Ahmed done"],
);
await call(GHULAM, "app_sales_save_result", {
  target: call1.id,
  payload: { ...partnership, asked: ["portfolio", "pricing"], next: null },
});
check(
  "saving again adds the new one and drops the old one",
  (await open(ahmed)).map(([title]) => title).sort(),
  ["Send portfolio", "Send pricing"],
);
const stepsOf = async (target) => (await page(GHULAM, target)).steps;
const tick = (user, target, done = true) =>
  call(user, "app_sales_tick_step", { target, done });
const [first, second] = (await stepsOf(ahmed)).filter((step) => !step.doneAt);
check(
  "nothing is planned until both are sent",
  (await tick(ARSLAN, first.id)).next,
  null,
);
const sent = await tick(ARSLAN, second.id);
check(
  "then a check in, three days later",
  [sent.next.title, sent.next.dueOn, sent.ask],
  ["Check in", await day(3), false],
);
await tick(ARSLAN, second.id, false);
check("unticking takes the check in back", (await open(ahmed)).length, 1);
const again = await tick(ARSLAN, second.id);
const checkIn = await tick(ARSLAN, again.next.id);
check("after the check in it asks what is next", checkIn.ask, true);
await call(ARSLAN, "app_sales_set_next", {
  target: ahmed,
  next: {
    mode: "step",
    title: "Send the contract",
    ownerId: GHULAM,
    dueOn: await day(1),
  },
});
check("and the answer becomes the next step", await open(ahmed), [
  ["Send the contract", "Ghulam", await day(1)],
]);
check(
  "someone given a step on another person's lead can open it",
  await call(GHULAM, "app_sales_save_step", {
    target: null,
    person_id: ahmed,
    meeting_id: null,
    title: "Draw the page",
    side: "ours",
    owner_id: BILAL,
    due_on: TODAY,
  }).then(async () => [
    (await page(BILAL, ahmed)).person.fullName,
    await board(BILAL),
  ]),
  ["Ahmed", ["Bea"]],
);

console.log("\n3. No show");
const sara = await add(ARSLAN, "Sara", cars);
const call2 = await book(ARSLAN, sara);
await endedAgo(call2.id, "10 minutes");
await call(GHULAM, "app_sales_no_show", { target: call2.id });
const card = async (target) => {
  const { person } = await page(GHULAM, target);
  return [person.stage, person.flag, person.misses];
};
check("the stage stays Meeting, with a label", await card(sara), [
  "meeting_booked",
  "no_show",
  1,
]);
check("three tries for the booker: today, day 2, day 5", await open(sara), [
  ["Ask for a new time", "Arslan", TODAY],
  ["Ask again for a new time", "Arslan", await day(2)],
  ["Last try for a new time", "Arslan", await day(5)],
]);
check("the booker is told", (await bell(ARSLAN))[0], "Sara did not show up");
check(
  "it is on Arslan's list today and not on Bilal's",
  [
    names((await today(ARSLAN)).steps).includes("Sara"),
    names((await today(BILAL)).steps).includes("Sara"),
    names((await today(GHULAM, BILAL)).steps),
  ],
  [true, false, ["Ahmed"]],
);
check(
  "it is under No shows, with a dot for Arslan",
  [
    names((await list(ARSLAN, "no_show")).rows),
    (await call(ARSLAN, "app_sales_soon")).action > 0,
    names((await list(BILAL, "all")).rows),
  ],
  [["Sara"], true, []],
);
await tick(ARSLAN, (await stepsOf(sara))[0].id);
const call3 = await book(ARSLAN, sara);
check(
  "a new time: label Rescheduled, the other tries stop",
  [await card(sara), await open(sara)],
  [["meeting_booked", "rescheduled", 1], []],
);
check(
  "the missed one stays in the history",
  (await page(GHULAM, sara)).meetings.map((item) => item.status).sort(),
  ["booked", "no_show"],
);
await endedAgo(call3.id, "5 minutes");
await call(ARSLAN, "app_sales_no_show", { target: call3.id });
check("missed twice", await card(sara), ["meeting_booked", "no_show", 2]);
await db.query(
  "update public.app_sales_steps set done_at = now() - interval '1 day', due_on = private.sales_today() - 1 where person_id = $1 and done_at is null and archived_at is null",
  [sara],
);
await call("server", "app_sales_reminders");
check(
  "no answer after the last try: Dormant, nothing left to do",
  [(await card(sara))[0], await open(sara)],
  ["dormant", []],
);

console.log("\n4. Forgotten result");
const zara = await add(ARSLAN, "Zara", cars);
const call4 = await book(ARSLAN, zara);
await endedAgo(call4.id, "1 minute");
const asked = async (user) =>
  one(
    "select count(*)::int as out from public.app_notifications where profile_id = $1 and kind = 'sales_notes_due' and href like '%' || $2 || '%'",
    [user, call4.id],
  );
const run = async () => {
  const { results } = await call("server", "app_sales_reminders");
  return [
    await asked(GHULAM),
    await asked(ABUBAKAR),
    await asked(ARSLAN),
    results.filter((item) => item.id === call4.id).map((item) => item.to),
  ];
};
check("at the end, both Super Admins once", await run(), [1, 1, 0, []]);
check("not again five minutes later", await run(), [1, 1, 0, []]);
await call(GHULAM, "app_sales_result_later", { target: call4.id });
check(
  "Remind me later keeps it closed for an hour",
  (await call(GHULAM, "app_sales_soon")).meetings
    .filter((item) => item.id === call4.id)
    .map((item) => new Date(item.later) > new Date()),
  [true],
);
await endedAgo(call4.id, "61 minutes");
check("an hour later the others are asked, the later one waits", await run(), [
  1,
  2,
  0,
  [],
]);
await db.query(
  "update public.app_sales_meetings set later = jsonb_build_object($2::text, now() - interval '1 minute') where id = $1",
  [call4.id, GHULAM],
);
check("then their own hour is over", await run(), [2, 2, 0, []]);
await db.query(
  "update public.app_sales_meetings set starts_at = now() - interval '26 hours', ends_at = now() - interval '25 hours' where id = $1",
  [call4.id],
);
check("the next morning: app and email", await run(), [
  3,
  3,
  0,
  [["abubakar@gamma.test", "ghulam@gamma.test"]],
]);
check("and then it stops", await run(), [3, 3, 0, []]);

console.log("\n5. Not now, and lost");
await call(GHULAM, "app_sales_save_result", {
  target: call4.id,
  payload: result({ next: { mode: "nurture", dueOn: await day(60) } }),
});
check(
  "parked with a date, nothing under Needs action",
  [
    (await card(zara))[0],
    (await page(GHULAM, zara)).person.revisitOn,
    names((await list(GHULAM)).rows).includes("Zara"),
  ],
  ["nurture", await day(60), false],
);
await db.query(
  "update public.app_sales_people set revisit_on = private.sales_today() where id = $1",
  [zara],
);
await today(ARSLAN);
check("on the date it is back, with something to do today", await open(zara), [
  ["Get back to them", "Arslan", TODAY],
]);
const call5 = await book(ARSLAN, omar);
await endedAgo(call5.id, "2 hours");
await call(ABUBAKAR, "app_sales_save_result", {
  target: call5.id,
  payload: result({ next: { mode: "lost", reason: "No budget" } }),
});
check(
  "lost closes the lead and its work",
  [(await card(omar))[0], await open(omar)],
  ["lost", []],
);

console.log("\n6. The same person twice");
await call(ARSLAN, "app_sales_log_message", {
  target: ahmed,
  direction: "sent",
  body: "Hi",
  on_date: TODAY,
});
const twin = { linkedinUrl: "https://linkedin.com/in/Ahmed-P/", fullName: "A" };
const [mine, theirs] = [
  await refused(ARSLAN, "app_sales_save_person", {
    target: null,
    payload: twin,
  }),
  await refused(BILAL, "app_sales_book", {
    target: null,
    person: { ...twin, linkedinUrl: "https://www.linkedin.com/in/ahmed-p" },
    slot_start: new Date(Date.now() + 9e8).toISOString(),
    slot_end: new Date(Date.now() + 9e8 + 6e5).toISOString(),
  }),
];
check(
  "it says who and when, and gives the link to whoever may open it",
  [
    mine.startsWith(`person_exists:${ahmed}:Arslan messaged them on `),
    /^person_exists/.test(theirs),
  ],
  [true, true],
);
await db.query(
  "update public.app_sales_steps set archived_at = now() where owner_id = $1",
  [BILAL],
);
const hidden = await refused(BILAL, "app_sales_save_person", {
  target: null,
  payload: twin,
});
check(
  "someone else gets the line without the link",
  [hidden.startsWith("Arslan messaged them on "), hidden.includes(ahmed)],
  [true, false],
);

console.log("\n7. Remind me");
await db.query(
  "update public.app_sales_settings set day_from = '18:00', digest_time = '09:00'",
);
const lina = await add(ARSLAN, "Lina", cars);
await call(ARSLAN, "app_sales_remind", {
  target: lina,
  who: null,
  on_date: await day(3),
  note: "Asked to talk after the holidays",
});
check("it is the next step on that date", await open(lina), [
  ["Asked to talk after the holidays", "Arslan", await day(3)],
]);
check(
  "without a time it comes in the morning",
  await one(
    "select to_char(remind_at at time zone x.timezone, 'HH24:MI') = x.digest_time as out from public.app_sales_steps, public.app_sales_settings x where person_id = $1",
    [lina],
  ),
  true,
);
check(
  "not for a day that has passed",
  await refused(ARSLAN, "app_sales_remind", {
    target: lina,
    who: null,
    on_date: await day(-1),
  }),
  "Pick today or a later date.",
);
await db.query(
  "update public.app_sales_steps set remind_at = now() - interval '1 minute', due_on = private.sales_today() where person_id = $1",
  [lina],
);
await db.query(
  "update public.app_sales_settings set digest_on = null, digest_time = '00:00'",
);
const { digest: lists } = await call("server", "app_sales_reminders");
await call("server", "app_sales_reminders");
const told = async (word) =>
  (
    await db.query(
      "select n.title, n.body from public.app_notifications n where n.profile_id = $1 and (n.title ilike $2 or n.body ilike $2) order by n.created_at",
      [ARSLAN, `%${word}%`],
    )
  ).rows.map((row) => [row.title, row.body]);
check(
  "on the day the app says who to message and what they said, once",
  await told("after the holidays"),
  [["Message Lina today", "Asked to talk after the holidays"]],
);
check(
  "the morning email has it too",
  lists
    .find((list) => list.name === "Arslan")
    ?.steps.some((step) => step.title === "Asked to talk after the holidays"),
  true,
);
const oldPage = await call(ARSLAN, "app_sales_today", { only_mine: true });
check(
  "a page opened before the update still gets its list",
  [Array.isArray(oldPage.notesDue), oldPage.steps.length],
  [true, (await call(ARSLAN, "app_sales_today", { who: null })).steps.length],
);
const reminder = (await stepsOf(lina))[0];
await call(ARSLAN, "app_sales_move_step", {
  target: reminder.id,
  on_date: await day(4),
});
check("it can move to another day", (await open(lina))[0][2], await day(4));

console.log("\n8. The Meetings page");
const all = await list(GHULAM, "all");
check(
  "old ones are there too, and the counts match the tabs",
  [
    all.total,
    all.counts.all,
    (await list(GHULAM, "upcoming")).total === all.counts.upcoming,
    (await list(GHULAM, "action")).total === all.counts.action,
  ],
  [5, 5, true, true],
);
const filtered = async (filters) =>
  names((await list(GHULAM, "all", filters)).rows);
check(
  "filters: type, result, search, campaign, who took it",
  [
    await filtered({ kind: "partnership" }),
    await filtered({ result: "no_show" }),
    await filtered({ search: "zar" }),
    await filtered({ campaign: hotels }),
    (await filtered({ host: GHULAM })).length,
  ],
  [["Ahmed"], ["Sara", "Sara"], ["Zara"], [], 5],
);
await db.query(
  "update public.app_sales_steps set archived_at = now() where person_id = $1",
  [ahmed],
);
check(
  "a met lead with nothing planned asks for a next step",
  (await list(GHULAM, "action", { noNext: "yes" })).rows.map((row) => [
    row.name,
    row.needsNow,
  ]),
  [["Ahmed", "next_step"]],
);
check(
  "Bilal's page stays empty, and strangers get no page",
  [
    (await list(BILAL, "all")).total,
    await refused(STRANGER, "app_sales_meeting_list", {}),
  ],
  [0, "You do not have access to this part of Sales."],
);
const range = {
  from_at: new Date(Date.now() - 9 * 86_400_000).toISOString(),
  to_at: new Date(Date.now() + 9 * 86_400_000).toISOString(),
};
const ben = await book(ARSLAN, younis);
const calendar = await call(BILAL, "app_sales_calendar", range);
check(
  "on the calendar someone else's meeting only blocks the time",
  [
    calendar.meetings.length,
    calendar.busy.some(
      (slot) =>
        new Date(slot.startsAt).getTime() === new Date(ben.startsAt).getTime(),
    ),
    JSON.stringify(calendar).includes("Younis"),
  ],
  [0, true, false],
);

console.log("\n9. A hot lead that goes quiet");
await db.query(
  "update public.app_sales_events set created_at = now() - interval '4 days' where person_id = $1",
  [ahmed],
);
const hot = await call("server", "app_sales_reminders");
check(
  "the owner and both Super Admins hear it, once",
  [
    hot.hot.map((item) => [item.name, item.to.length]),
    (await call("server", "app_sales_reminders")).hot.length,
    (await bell(ARSLAN))[0],
  ],
  [[["Ahmed", 3]], 0, "Ahmed is hot and has gone quiet"],
);

console.log("\n10. Cancelled and moved");
await call(GHULAM, "app_sales_reschedule", {
  target: ben.id,
  slot_start: new Date(Date.now() + 8.3e8).toISOString(),
  slot_end: new Date(Date.now() + 8.3e8 + 6e5).toISOString(),
});
check(
  "a moved meeting says Rescheduled",
  (await card(younis))[1],
  "rescheduled",
);
await call(GHULAM, "app_sales_cancel", { target: ben.id });
check("a cancelled one goes back to where it was", await card(younis), [
  "sourced",
  null,
  0,
]);

console.log("\n11. Missed before this update");
const oldMiss = await add(ARSLAN, "Old miss", cars);
const call9 = await book(ARSLAN, oldMiss);
await endedAgo(call9.id, "2 days");
await call(GHULAM, "app_sales_no_show", { target: call9.id });
await db.query("delete from public.app_sales_steps where person_id = $1", [
  oldMiss,
]);
const fill = readFileSync(
  new URL(
    "../supabase/migrations/202612270004_sales_missed_follow_ups.sql",
    import.meta.url,
  ),
  "utf8",
);
await db.exec(fill);
await db.exec(fill);
check("they get their three tries, once", await open(oldMiss), [
  ["Ask for a new time", "Arslan", TODAY],
  ["Ask again for a new time", "Arslan", await day(2)],
  ["Last try for a new time", "Arslan", await day(5)],
]);

await db.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
