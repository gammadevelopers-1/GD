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
const OWNER = "d0f00000-0000-4000-8000-000000000001";
const SELLER = "d0f00000-0000-4000-8000-000000000002";
const OTHER = "d0f00000-0000-4000-8000-000000000003";
const READER = "d0f00000-0000-4000-8000-000000000004";
const STRANGER = "d0f00000-0000-4000-8000-000000000005";
for (const [id, name, role] of [
  [OWNER, "Host", "owner"],
  [SELLER, "Seller", "member"],
  [OTHER, "Other", "member"],
  [READER, "Reader", "member"],
  [STRANGER, "Stranger", "member"],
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

const tabsOf = async (id) =>
  (
    await db.query("select tab_access from public.app_profiles where id = $1", [
      id,
    ])
  ).rows[0].tab_access;
const setTabs = (id, tabs) =>
  db.query("update public.app_profiles set tab_access = $2 where id = $1", [
    id,
    JSON.stringify(tabs),
  ]);

console.log("\n1. Who gets in");
for (const target of [SELLER, OTHER])
  await call(OWNER, "app_sales_set_access", {
    target,
    can_use: true,
    can_setup: true,
    can_review: false,
  });
check(
  "turning Sales on gives the new tab",
  (await tabsOf(SELLER)).sales_warm,
  "write",
);
const SALES = [
  "today",
  "warm",
  "campaigns",
  "pipeline",
  "meetings",
  "calendar",
  "jobs",
];
await setTabs(
  READER,
  Object.fromEntries(SALES.map((tab) => [`sales_${tab}`, "read"])),
);
await db.query("update public.app_sales_settings set host_id = $1", [OWNER]);

const loose = await db.query(`
  select p.proname from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname like 'app\\_sales\\_%'
    and p.provolatile = 'v' and p.prosrc like '%private.require_sales()%'
`);
check("no function that changes something is open to Read", loose.rows, []);

const add = (fullName, more = {}, user = SELLER) =>
  call(user, "app_sales_save_person", {
    target: null,
    payload: { fullName, linkedinUrl: "", ...more },
  });
const page = (id) => call(OWNER, "app_sales_person", { target: id });
const book = async (id, hoursAway, user = SELLER) => {
  const start = new Date(Date.now() + 3 * 86_400_000);
  start.setUTCHours(hoursAway.hour ?? 9, 0, 0, 0);
  const meeting = await call(user, "app_sales_book", {
    target: id,
    person: {},
    slot_start: start.toISOString(),
    slot_end: new Date(start.getTime() + 1_800_000).toISOString(),
    title: "GD x Test",
  });
  await db.query(
    "update public.app_sales_meetings set starts_at = now() + $2::interval, ends_at = now() + $2::interval + interval '30 minutes', scheduled_at = now() - interval '5 days' where id = $1",
    [meeting.id, hoursAway.from],
  );
  return meeting.id;
};
const today = async (user, who = null) => {
  const data = await call(user, "app_sales_today", { who });
  const names = (list) => list.map((item) => item.name ?? item.fullName).sort();
  return {
    meetings: names(data.meetings.filter((item) => item.status === "booked")),
    results: names(data.results),
    steps: names(data.steps),
    messages: names(data.messages),
  };
};
const warm = async (user = OWNER, filters = {}) =>
  (await call(user, "app_sales_warm_leads", { filters })).rows;
const names = (rows) => rows.map((row) => row.fullName);

const ana = await add("Ana");
const CANNOT = "You can look at Sales, but not change it.";
for (const [fn, args] of [
  ["app_sales_set_star", { target: ana, starred: true }],
  ["app_sales_no_show", { target: ana }],
  ["app_sales_save_notes", { target: ana, notes: "{}" }],
  ["app_sales_unlink_event", { target: ana }],
  ["app_sales_change_lead", { target: ana, person: ana }],
  ["app_sales_set_warm", { target: ana, turn_on: true }],
  ["app_sales_add_warm", { person: '{"fullName":"X"}' }],
  ["app_sales_set_owner", { target: ana, new_owner: READER }],
])
  check(`Read can not use ${fn}`, await refused(READER, fn, args), CANNOT);
check(
  "Read still sees the lists",
  [
    await refused(READER, "app_sales_today", {}),
    await refused(READER, "app_sales_warm_leads", {}),
  ],
  ["allowed", "allowed"],
);
await setTabs(OTHER, { sales_jobs: "write" });
check(
  "a person with only Jobs does not see warm leads",
  await refused(OTHER, "app_sales_warm_leads", {}),
  "You do not have access to this part of Sales.",
);
check(
  "someone outside Sales gets nothing for the light",
  [
    await call(STRANGER, "app_sales_soon"),
    await call(OTHER, "app_sales_soon"),
    await refused(null, "app_sales_soon", {}).then(
      (text) => text !== "allowed",
    ),
  ],
  [null, null, true],
);
await setTabs(
  OTHER,
  Object.fromEntries(SALES.map((tab) => [`sales_${tab}`, "write"])),
);

console.log("\n2. Alerts");
await book(ana, { from: "2 hours", hour: 9 });
const ben = await add("Ben", {}, OTHER);
await book(ben, { from: "3 hours", hour: 11 }, OTHER);
check(
  "the Super Admin sees everyone's meetings",
  (await today(OWNER)).meetings,
  ["Ana", "Ben"],
);
check(
  "a salesperson sees only their own, even when they ask for all",
  [(await today(SELLER)).meetings, (await today(OTHER, SELLER)).meetings],
  [["Ana"], ["Ben"]],
);
const soon = async (user) =>
  (await call(user, "app_sales_soon")).meetings
    .filter((item) => new Date(item.endsAt) > new Date())
    .map((item) => [item.name, item.mine]);
check(
  "the light follows the same rule",
  [await soon(OWNER), await soon(SELLER)],
  [
    [
      ["Ana", true],
      ["Ben", true],
    ],
    [["Ana", true]],
  ],
);
const cat = await add("Cat");
const missed = await book(cat, { from: "-3 hours", hour: 13 });
check(
  "an ended meeting asks if it was held, and has no light",
  [(await today(SELLER)).results, (await soon(SELLER)).length],
  [["Cat"], 1],
);
await call(SELLER, "app_sales_no_show", { target: missed });
const afterMiss = await today(SELLER);
check(
  "a missed one asks for a new time instead, three times",
  [afterMiss.results, afterMiss.steps],
  [[], ["Cat", "Cat", "Cat"]],
);
check(
  "someone else's missed meeting is not on my page",
  (await today(OTHER)).steps,
  [],
);
await book(cat, { from: "26 hours", hour: 15 });
check("a new time takes them off the list", (await today(SELLER)).steps, []);

const step = (id, days, user = SELLER, title = "Follow up") =>
  db
    .query("select (private.sales_today() + $1::int)::text as day", [days])
    .then(({ rows }) =>
      call(user, "app_sales_save_step", {
        target: null,
        person_id: id,
        meeting_id: null,
        title,
        side: "ours",
        owner_id: null,
        due_on: rows[0].day,
      }),
    );
await step(ana, -2);
await step(ben, 0, OTHER);
check(
  "follow ups are split the same way",
  [(await today(OWNER)).steps, (await today(SELLER)).steps],
  [["Ana", "Ben"], ["Ana"]],
);

console.log("\n3. The reminder before a meeting");
await call(SELLER, "app_sales_set_owner", { target: ana, new_owner: OTHER });
const bell = async (user, kind) =>
  (
    await db.query(
      "select title from public.app_notifications where profile_id = $1 and kind = $2",
      [user, kind],
    )
  ).rows.map((row) => row.title);
check("the new owner of a lead is told", await bell(OTHER, "sales_step"), [
  "Ana is your lead now",
]);
await db.query(
  "update public.app_sales_meetings set starts_at = now() + interval '25 minutes', ends_at = now() + interval '1 hour' where person_id = $1",
  [ana],
);
await call("server", "app_sales_reminders");
const told = async (user) =>
  (await bell(user, "sales_meeting_soon")).filter((title) =>
    title.startsWith("Meeting with Ana at"),
  ).length;
check(
  "host, booker and lead owner hear about it once",
  [await told(OWNER), await told(SELLER), await told(OTHER)],
  [1, 1, 1],
);
await call("server", "app_sales_reminders");
check("not twice", await told(OWNER), 1);

console.log("\n4. Warm leads");
check("nobody was met yet", await warm(), []);
const dan = await add("Dan", { company: "Dan Ltd" });
const held = await book(dan, { from: "-2 hours", hour: 6 });
await call(OWNER, "app_sales_finish_meeting", { target: held });
const [first] = await warm();
check(
  "a held meeting adds the lead, warm, with the meeting",
  [
    first.fullName,
    first.temperature,
    first.lastMeeting.id === held,
    first.next,
  ],
  ["Dan", "warm", true, null],
);
check(
  "moving the stage by hand adds them too",
  await (async () => {
    const eve = await add("Eve");
    await call(SELLER, "app_sales_move", {
      target: eve,
      to_stage: "meeting_done",
      fields: "{}",
    });
    return names(await warm()).includes("Eve");
  })(),
  true,
);
check(
  "a booked or missed meeting does not",
  names(await warm()).some((name) => ["Ana", "Ben", "Cat"].includes(name)),
  false,
);

const doc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Wants a demo" }] },
  ],
};
const dayIn = async (days) =>
  (
    await db.query("select (private.sales_today() + $1::int)::text as day", [
      days,
    ])
  ).rows[0].day;
const fay = await call(OTHER, "app_sales_add_warm", {
  person: JSON.stringify({
    fullName: "Fay",
    company: "Fay Co",
    linkedinUrl: "https://www.linkedin.com/in/fay-co",
  }),
  notes: JSON.stringify(doc),
  due_on: await dayIn(1),
});
const fayPage = await page(fay);
check(
  "added by hand with notes and a follow up",
  [
    fayPage.person.warm,
    fayPage.person.stage,
    fayPage.person.temperature,
    fayPage.person.ownerId === OTHER,
    fayPage.notes.content[0].content[0].text,
    fayPage.steps.map((item) => [item.title, item.dueOn]),
  ],
  [
    true,
    "meeting_done",
    "warm",
    true,
    "Wants a demo",
    [["Follow up", await dayIn(1)]],
  ],
);
check(
  "the same LinkedIn link is not added twice",
  await refused(OTHER, "app_sales_add_warm", {
    person: JSON.stringify({
      fullName: "Fay again",
      linkedinUrl: "https://www.linkedin.com/in/fay-co",
    }),
  }),
  `person_exists:${fay}:Other already has this lead.`,
);
await step(dan, -1);
check("the overdue one is on top", names(await warm()), ["Dan", "Fay", "Eve"]);
check("a salesperson sees only their own", names(await warm(SELLER)), [
  "Dan",
  "Eve",
]);
const list = await call(OWNER, "app_sales_warm_leads", {});
check("the counts", [list.total, list.overdue], [3, 1]);
for (const [follow, expected] of [
  ["overdue", ["Dan"]],
  ["today", []],
  ["week", ["Fay"]],
  ["none", ["Eve"]],
])
  check(
    `follow up filter: ${follow}`,
    names(await warm(OWNER, { follow })),
    expected,
  );
check(
  "filter by whose lead it is, and search",
  [
    names(await warm(OWNER, { owner: OTHER })),
    names(await warm(OWNER, { search: "dan ltd" })),
  ],
  [["Fay"], ["Dan"]],
);
check(
  "one page at a time",
  names((await call(OWNER, "app_sales_warm_leads", { skip: 1, take: 1 })).rows),
  ["Fay"],
);

const target = crypto.randomUUID();
await call(SELLER, "app_sales_save_campaign", {
  target,
  payload: { name: "Old campaign", profileName: "" },
});
await call(SELLER, "app_sales_save_person", {
  target: dan,
  payload: { campaignId: target },
});
await call(SELLER, "app_sales_archive_setup", {
  what: "campaign",
  target,
  archived: true,
});
check(
  "an archived campaign does not hide someone we met",
  [
    names(await warm()).includes("Dan"),
    names(await warm(OWNER, { campaign: target })),
  ],
  [true, ["Dan"]],
);

await call(OWNER, "app_sales_set_warm", { target: fay, turn_on: false });
check("taken off by hand", names(await warm()).includes("Fay"), false);
await call(OWNER, "app_sales_set_warm", { target: fay, turn_on: true });
await call(OWNER, "app_sales_set_warm", { target: ben, turn_on: true });
check(
  "a lead we did not meet can be put there and keeps the stage",
  [names(await warm()).includes("Ben"), (await page(ben)).person.stage],
  [true, "meeting_booked"],
);

const gus = await add("Gus");
const hal = await add("Hal");
const past = new Date(Date.now() - 86_400_000);
const linked = await call(SELLER, "app_sales_link_event", {
  target: hal,
  payload: {
    eventId: "event00001",
    title: "GD x Gus",
    startsAt: past.toISOString(),
    endsAt: new Date(past.getTime() + 1_800_000).toISOString(),
  },
});
await call(OWNER, "app_sales_finish_meeting", { target: linked.id });
check("a linked meeting counts too", names(await warm()).includes("Hal"), true);
await call(SELLER, "app_sales_change_lead", { target: linked.id, person: gus });
const moved = names(await warm());
check(
  "a meeting that belonged to another lead moves the place with it",
  [
    moved.includes("Gus"),
    moved.includes("Hal"),
    (await page(hal)).person.stage,
  ],
  [true, false, "sourced"],
);
await call(SELLER, "app_sales_unlink_event", { target: linked.id });
check(
  "unlinking it takes that lead off as well",
  [names(await warm()).includes("Gus"), (await page(gus)).person.stage],
  [false, "sourced"],
);
await call(SELLER, "app_sales_set_warm", { target: gus, turn_on: true });

await call(SELLER, "app_sales_remove_person", { target: gus });
check("a removed lead is gone", names(await warm()).includes("Gus"), false);
check(
  "a lead can not be given to someone outside Sales",
  await refused(OWNER, "app_sales_set_owner", {
    target: ben,
    new_owner: STRANGER,
  }),
  "That person does not have access to Sales.",
);

console.log("\n5. Many leads to a new owner are one alert");
const camp = async (name) =>
  (
    await db.query(
      "insert into public.app_sales_campaigns (id, name) values (gen_random_uuid(), $1) returning id",
      [name],
    )
  ).rows[0].id;
const [north, south] = [await camp("North"), await camp("South")];
const many = [];
for (const [name, campaignId] of [
  ["Ida", north],
  ["Jon", north],
  ["Kim", north],
  ["Lea", south],
  ["Mia", null],
])
  many.push(await add(name, { campaignId }, OWNER));
const [ida, jon, kim, lea, mia] = many;
const give = async (user, targets, new_owner, more = null) => {
  await db.query("delete from public.app_notifications where kind = $1", [
    "sales_step",
  ]);
  const owner = { kind: "owner", value: new_owner };
  const answer = await call(user, "app_sales_bulk", {
    targets,
    change: more ? { kind: "many", changes: [...more, owner] } : owner,
  }).catch((error) => error.message);
  const { rows } = await db.query(
    "select title, href from public.app_notifications where kind = $1 and profile_id = $2",
    ["sales_step", new_owner],
  );
  return [answer.changed ?? answer, ...rows.map((r) => [r.title, r.href])];
};
check("one alert for three leads", await give(OWNER, [ida, jon, kim], OTHER), [
  3,
  ["3 leads are yours now", `/sales/campaigns/${north}?owner=${OTHER}`],
]);
check(
  "leads that were theirs already do not count, one lead is named",
  await give(OWNER, [ida, jon, lea], OTHER),
  [3, ["Lea is your lead now", `/sales/people/${lea}`]],
);
check("nothing new, no alert", await give(OWNER, many.slice(0, 4), OTHER), [4]);
check(
  "leads of two campaigns open the Pipeline",
  await give(OWNER, [ida, lea], SELLER),
  [2, ["2 leads are yours now", `/sales/pipeline?owner=${SELLER}`]],
);
check(
  "a new owner and a new stage in one click",
  await give(OWNER, [jon, kim, mia], SELLER, [
    { kind: "campaign", value: south },
    { kind: "stage", value: "request_sent", fields: {} },
  ]),
  [3, ["3 leads are yours now", `/sales/campaigns/${south}?owner=${SELLER}`]],
);
check(
  "a lead that keeps its owner because another change failed is not in the alert",
  await give(OWNER, [jon, crypto.randomUUID()], OTHER, [
    { kind: "stage", value: "connected", fields: {} },
  ]),
  [1, ["Jon is your lead now", `/sales/people/${jon}`]],
);
check(
  "no alert about what you gave yourself",
  await give(OWNER, many, OWNER),
  [5],
);
check(
  "someone outside Sales gets no leads and no alert",
  await give(OWNER, many, STRANGER),
  [0],
);
check(
  "every lead still has the line in its history",
  (
    await db.query(
      "select count(*)::int n from public.app_sales_events where kind = 'owner' and person_id = $1",
      [ida],
    )
  ).rows[0].n,
  3,
);

await db.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
