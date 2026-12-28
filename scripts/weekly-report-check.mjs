// The weekly performance report, the two sides of the CNIC and the rule book.
// Runs on a throwaway database.
import { readFileSync } from "node:fs";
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
const { readReportWeek, reportHref, reportWeeks, weekDays, weekName } =
  await import("../lib/work/report-week.ts");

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
const id = (n) => `ee000000-0000-4000-8000-00000000000${n}`;
const [BOSS, ADMIN, PLAIN_ADMIN, DEV, NO_TABS, IDLE, GONE, CLIENT] = [
  1, 2, 3, 4, 5, 6, 7, 8,
].map(id);
for (const [account, name, role] of [
  [BOSS, "Boss", "owner"],
  [ADMIN, "Admin", "member"],
  [PLAIN_ADMIN, "Plain", "member"],
  [DEV, "Dev", "member"],
  [NO_TABS, "Notabs", "member"],
  [IDLE, "Idle", "member"],
  [GONE, "Gone", "member"],
  [CLIENT, "Client", "client"],
])
  await db.query("select dev.add_account($1)", [
    JSON.stringify({
      id: account,
      email: `${name}@check.test`.toLowerCase(),
      password: "x".repeat(12),
      app_metadata: { role },
      user_metadata: { full_name: name },
    }),
  ]);

const rows = async (sql, values) => (await db.query(sql, values)).rows;
const tabs = (account, access, admin = false) =>
  db.query(
    `update public.app_profiles set tab_access = $2${admin ? ", role = 'owner', member_type = 'admin'" : ""} where id = $1`,
    [account, JSON.stringify(access)],
  );
await tabs(ADMIN, { performance: "write", employees: "write" }, true);
await tabs(PLAIN_ADMIN, { projects: "write" }, true);
await tabs(DEV, { projects: "write", performance: "write" });

async function as(user, sql, values = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user, role: "authenticated" }),
      ]);
      await tx.exec("set local role authenticated");
      return (await tx.query(sql, values)).rows;
    });
  } catch (error) {
    return `refused ${error.code}`;
  }
}

const people = {};
for (const [account, name] of [
  [PLAIN_ADMIN, "Plain"],
  [DEV, "Dev"],
  [NO_TABS, "Notabs"],
  [IDLE, "Idle"],
  [GONE, "Gone"],
])
  [{ id: people[name] }] = await rows(
    "insert into public.app_work_people (name, sort, profile_id) values ($1, 9, $2) on conflict (profile_id) do update set name = excluded.name returning id",
    [name, account],
  );
const task = (title, person, day) =>
  rows(
    "insert into public.app_work_tasks (title, person_id, task_date) values ($1, $2, $3) returning id",
    [title, people[person], day],
  );
// 21 Dec 2026 is a Monday.
for (const [title, person, day] of [
  ["Cart", "Dev", "2026-12-21"],
  ["Sunday work", "Dev", "2026-12-27"],
  ["Next week", "Dev", "2026-12-28"],
  ["Copy", "Notabs", "2026-12-23"],
  ["Plan", "Plain", "2026-12-22"],
  ["Left", "Gone", "2026-12-22"],
  ["Later", "Idle", "2026-12-30"],
])
  await task(title, person, day);
await rows(
  "update public.app_profiles set is_active = false, archived_at = now() where id = $1",
  [GONE],
);
const at = (day, time) => `2026-12-${day}T${time}:00+05:00`;

console.log("1. When it goes out\n");
const setTime = (day, time) =>
  db.query(
    "update public.app_people_settings set report_day = $1, report_time = $2 where id",
    [day, time],
  );
check(
  "Saturday 9:00 PM to start with",
  await rows(
    "select report_day, report_time::text as at from public.app_people_settings",
  ),
  [{ report_day: 6, at: "21:00:00" }],
);
const saturday = { day: 6, time: "21:00" };
const weeks = (time, now) => {
  const { last, next } = reportWeeks(time, new Date(now));
  return [last, next.day, next.week];
};
check("a minute before", weeks(saturday, at(26, "20:59")), [
  "2026-12-14",
  "2026-12-26",
  "2026-12-21",
]);
check("on the minute", weeks(saturday, at(26, "21:00")), [
  "2026-12-21",
  "2027-01-02",
  "2026-12-28",
]);
check(
  "early in the week it is about the week before",
  weeks({ day: 1, time: "09:00" }, at(28, "10:00")),
  ["2026-12-21", "2027-01-04", "2026-12-28"],
);
const wrong = [];
for (let day = 1; day <= 7; day += 1)
  for (const time of ["00:00", "09:30", "23:45"]) {
    await setTime(day, time);
    for (let hours = 0; hours < 24 * 8; hours += 5) {
      const now = new Date(Date.parse(at(20, "00:15")) + hours * 3_600_000);
      const [{ week }] = await rows(
        "select week::text from private.report_moment($1)",
        [now.toISOString()],
      );
      if (week !== reportWeeks({ day, time }, now).last)
        wrong.push([day, time, now.toISOString()]);
    }
  }
check("the page and the database agree on the week", wrong, []);
await setTime(6, "21:00");
check(
  "weeks in words and in the address",
  [
    weekDays("2026-12-21", "2026-12-28"),
    weekDays("2026-12-28", "2026-12-28"),
    weekDays("2025-12-15", "2026-12-28"),
    weekName("2026-12-28", "2026-12-28"),
    weekName("2026-12-21", "2026-12-28"),
    reportHref("2026-12-21"),
    reportHref("2026-12-28", "x"),
  ],
  [
    "21 to 27 Dec",
    "28 Dec to 3 Jan",
    "15 to 21 Dec 2025",
    "This week",
    "Week 52",
    "/performance?week=2026-W52",
    "/performance/x?week=2026-W53",
  ],
);
check(
  "a week from the address",
  ["2026-W52", "2026-W53", "2027-W01", "junk", undefined].map((value) =>
    readReportWeek(value, "2026-12-28"),
  ),
  ["2026-12-21", "2026-12-28", null, null, null],
);

console.log("\n2. Sending\n");
const due = async (when) =>
  (
    await rows(
      "select email, week::text, whole from public.app_weekly_report_due($1) order by email",
      [when],
    )
  ).map(({ email, week, whole }) => [
    email.split("@")[0],
    week,
    whole ? "team" : "own",
  ]);
check("nothing on Monday for an old week", await due(at(21, "10:00")), []);
const all = [
  ["admin", "2026-12-21", "team"],
  ["boss", "2026-12-21", "team"],
  ["dev", "2026-12-21", "own"],
  ["notabs", "2026-12-21", "own"],
  ["plain", "2026-12-21", "own"],
];
check(
  "everyone with a task gets their own, the Super Admin the team",
  await due(at(26, "21:02")),
  all,
);
check(
  "each gets one alert",
  await rows(
    "select p.full_name as name, n.body, n.href from public.app_notifications n join public.app_profiles p on p.id = n.profile_id where n.kind = 'performance' and p.id in ($1, $2, $3) order by 1",
    [BOSS, DEV, IDLE],
  ),
  [
    {
      name: "Boss",
      body: "The performance report of the team for 21 to 27 Dec is available.",
      href: "/performance?week=2026-W52",
    },
    {
      name: "Dev",
      body: "Your performance report for 21 to 27 Dec is available.",
      href: "/performance?week=2026-W52",
    },
  ],
);
await rows("select public.app_weekly_report_emailed('2026-12-21', $1)", [
  [BOSS, ADMIN, DEV, NO_TABS],
]);
check("only a failed email is tried again", await due(at(26, "21:07")), [
  ["plain", "2026-12-21", "own"],
]);
await due(at(26, "21:12"));
check("three times at most", await due(at(26, "21:17")), []);
check(
  "still one alert each",
  await rows(
    "select count(*)::int as n from public.app_notifications where kind = 'performance'",
  ),
  [{ n: 5 }],
);
check("quiet for the rest of the week", await due(at(28, "10:00")), []);
await setTime(7, "20:00");
check("a new time does not send it twice", await due(at(27, "20:05")), []);
await setTime(6, "21:00");
check("the next week goes out too", await due("2027-01-02T21:01:00+05:00"), [
  ["admin", "2026-12-28", "team"],
  ["boss", "2026-12-28", "team"],
  ["dev", "2026-12-28", "own"],
  ["idle", "2026-12-28", "own"],
]);
check(
  "a week with no tasks sends nothing",
  await due("2027-01-09T21:01:00+05:00"),
  [],
);
check(
  "only the timer can send",
  await as(BOSS, "select * from public.app_weekly_report_due()"),
  "refused 42501",
);

console.log("\n3. Who sees what\n");
const mine =
  "select week::text, seen_at is not null as seen from public.app_weekly_reports order by week desc";
check("own reports only", await as(DEV, mine), [
  { week: "2026-12-28", seen: false },
  { week: "2026-12-21", seen: false },
]);
await as(DEV, "select public.app_weekly_report_seen('2026-12-28')");
check("opening it marks it", await as(DEV, mine), [
  { week: "2026-12-28", seen: true },
  { week: "2026-12-21", seen: false },
]);
check(
  "and its alert",
  await rows(
    "select href from public.app_notifications where kind = 'performance' and profile_id = $1 and read_at is null",
    [DEV],
  ),
  [{ href: "/performance?week=2026-W52" }],
);
check(
  "nobody writes the list by hand",
  await as(
    DEV,
    "update public.app_weekly_reports set seen_at = null returning week",
  ),
  "refused 42501",
);
const report = async (user, person = null) => {
  const found = await as(
    user,
    "select public.app_performance('2026-12-21', '2026-12-27', $1) as r",
    [person],
  );
  return typeof found === "string"
    ? found
    : [
        found[0].r.tasks.map((item) => item.title).sort(),
        found[0].r.people.map((item) => item.name).sort(),
      ];
};
const team = [
  ["Cart", "Copy", "Left", "Plan", "Sunday work"],
  ["Dev", "Gone", "Notabs", "Plain"],
];
check("the Super Admin sees the team", await report(BOSS), team);
check("an Admin with the tab too", await report(ADMIN), team);
check("an Admin without it sees their own", await report(PLAIN_ADMIN), [
  ["Plan"],
  ["Plain"],
]);
check("a member sees their own", await report(DEV), [
  ["Cart", "Sunday work"],
  ["Dev"],
]);
check("also without the Projects tab", await report(NO_TABS), [
  ["Copy"],
  ["Notabs"],
]);
check("not another person", await report(DEV, people.Notabs), [[], []]);
check("one person for the Super Admin", await report(BOSS, people.Idle), [
  [],
  ["Idle"],
]);
check("a client gets nothing", await report(CLIENT), "refused 42501");
check("nobody without an account", await report(GONE), "refused 42501");
const [{ r: full }] = await as(
  DEV,
  "select public.app_performance('2026-12-21', '2026-12-21') as r",
);
check(
  "a task comes with its moves",
  full.tasks[0].moves.map((move) => [move.from_status, move.to_status]),
  [[null, "todo"]],
);

console.log("\n4. The setting\n");
const save = (user) =>
  as(user, "select public.app_report_time_save(5, '18:30')");
check(
  "only the Super Admin sets it",
  [
    await save(ADMIN),
    await save(DEV),
    await as(
      ADMIN,
      "update public.app_people_settings set report_day = 1 where id",
    ),
  ],
  ["refused 42501", "refused 42501", "refused 42501"],
);
await save(BOSS);
check(
  "and it is saved",
  await as(
    DEV,
    "select report_day, report_time::text as at from public.app_people_settings",
  ),
  [{ report_day: 5, at: "18:30:00" }],
);

console.log("\n5. CNIC front and back\n");
const file = (name, side = null, kind = "id") =>
  as(
    BOSS,
    "insert into public.app_documents (profile_id, document_type, file_name, storage_path, uploaded_by, cnic_side) values ($1, $2, $3, $3, $4, $5)",
    [DEV, kind, name, BOSS, side],
  );
for (const name of ["one", "two", "three"]) {
  await file(name);
  await db.query(
    "update public.app_documents set created_at = now() + $2::interval where file_name = $1",
    [name, `${["one", "two", "three"].indexOf(name)} minutes`],
  );
}
const migration = readFileSync(
  new URL(
    "../supabase/migrations/202612280018_cnic_sides_and_rule_book.sql",
    import.meta.url,
  ),
  "utf8",
);
await db.exec(
  migration.slice(
    migration.indexOf("with numbered as"),
    migration.indexOf("create unique index"),
  ),
);
check(
  "pictures from before take the two places",
  await rows(
    "select file_name as name, cnic_side as side from public.app_documents order by created_at",
  ),
  [
    { name: "one", side: "front" },
    { name: "two", side: "back" },
    { name: "three", side: null },
  ],
);
check(
  "one picture for each side",
  await file("again", "front"),
  "refused 23505",
);
const remove = (user, name) =>
  as(
    user,
    "update public.app_documents set archived_at = now() where file_name = $1",
    [name],
  );
const kept = () =>
  rows(
    "select count(*)::int as n from public.app_documents where archived_at is null",
  );
await remove(DEV, "one");
check("a member cannot remove a file", await kept(), [{ n: 3 }]);
check(
  "the Super Admin and an Admin can",
  [await remove(BOSS, "one"), await remove(ADMIN, "three"), await kept()],
  [[], [], [{ n: 1 }]],
);
check(
  "a member does not see removed ones",
  await as(DEV, "select file_name from public.app_documents"),
  [{ file_name: "two" }],
);
check("a removed one makes room", await file("again", "front"), []);
check(
  "a side is only for a CNIC",
  await file("deal", "front", "contract"),
  "refused 23514",
);

console.log("\n6. The rule book\n");
const book = (words) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
  });
const write = async (user, words, seen = null) => {
  const done = await as(
    user,
    "select public.app_rule_book_save($1, $2)::text as at",
    [book(words), seen],
  );
  return typeof done === "string" ? done : done[0].at;
};
check("a member cannot write it", await write(DEV, "No"), "refused 42501");
const first = await write(BOSS, "Be on time");
check("the first save", typeof first, "string");
check("a second first save is refused", await write(ADMIN, "Mine"), null);
const second = await write(ADMIN, "Be kind", first);
check("an Admin can change it", typeof second, "string");
check(
  "an old copy does not write over it",
  await write(BOSS, "Old", first),
  null,
);
const read = "select body from public.app_rule_book";
check(
  "the team reads it, a client does not",
  [
    (await as(NO_TABS, read))[0].body.content[0].content[0].text,
    await as(CLIENT, read),
    await as(DEV, "update public.app_rule_book set body = '{}' returning id"),
  ],
  ["Be kind", [], "refused 42501"],
);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
