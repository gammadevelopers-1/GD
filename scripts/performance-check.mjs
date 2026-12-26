// How the performance report counts hours, reviews and scores. Runs on a throwaway database.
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
const { hoursLabel, scoreOf, summary, taskTimes, workedHours } =
  await import("../lib/work/report.ts");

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

// Pakistan time. 21 Dec 2026 is a Monday.
const at = (day, time) =>
  new Date(
    `2026-12-${String(day).padStart(2, "0")}T${time}:00+05:00`,
  ).toISOString();
const hours = {
  starts: "10:00",
  ends: "19:00",
  workDays: [1, 2, 3, 4, 5],
  daysOff: new Set(["2026-12-24"]),
};
const worked = (from, to) => Number(workedHours(from, to, hours).toFixed(2));

console.log("1. Hours of work\n");
check(
  "same day counts as it happened",
  worked(at(21, "08:00"), at(21, "22:30")),
  14.5,
);
check(
  "past midnight in one sitting",
  worked(at(21, "22:00"), at(22, "01:00")),
  3,
);
check(
  "over night only working hours",
  worked(at(21, "17:00"), at(22, "11:00")),
  3,
);
check(
  "handed in late the next day",
  worked(at(21, "17:00"), at(22, "21:00")),
  13,
);
check("a weekend does not count", worked(at(18, "18:00"), at(21, "11:00")), 2);
check("a day off does not count", worked(at(23, "18:00"), at(25, "11:00")), 2);
check(
  "handed in before the day starts",
  worked(at(21, "17:00"), at(22, "08:00")),
  2,
);
check("nothing backwards", worked(at(22, "10:00"), at(21, "10:00")), 0);

console.log("\n2. One task\n");
const now = at(23, "19:00");
const times = (moves, status, given = null) => {
  const { waited, reviews, took, working, score } = taskTimes(
    moves.map(([from, to, when]) => ({ from, to, at: when })),
    { status, given, hours, now },
  );
  const round = (value) => (value === null ? null : Number(value.toFixed(2)));
  return [round(waited), reviews.map(round), round(took), working, score];
};
const start = [null, "todo", at(21, "10:00")];
check(
  "two hours to start, three hours of work",
  times(
    [
      start,
      ["todo", "in_progress", at(21, "12:00")],
      ["in_progress", "in_review", at(21, "15:00")],
    ],
    "in_review",
    4,
  ),
  [2, [3], 3, false, 100],
);
const twoReviews = [
  start,
  ["todo", "in_progress", at(21, "10:30")],
  ["in_progress", "in_review", at(21, "14:30")],
  ["in_review", "in_progress", at(21, "16:00")],
  ["in_progress", "in_review", at(21, "17:00")],
  ["in_review", "done", at(21, "18:00")],
];
check("a second review is counted", times(twoReviews, "done", 5), [
  0.5,
  [4, 1],
  5,
  false,
  90,
]);
check("over the hours and a second review", times(twoReviews, "done", 2.5), [
  0.5,
  [4, 1],
  5,
  false,
  40,
]);
check("no given hours, no score", times(twoReviews, "done"), [
  0.5,
  [4, 1],
  5,
  false,
  null,
]);
check(
  "a slip is not a review",
  times(
    [
      start,
      ["todo", "in_progress", at(21, "10:00")],
      ["in_progress", "in_review", at(21, "12:00")],
      ["in_review", "in_progress", at(21, "12:30")],
      ["in_progress", "in_review", at(21, "12:30")],
    ],
    "in_review",
    2,
  ),
  [0, [2], 2, false, 100],
);
check(
  "blocked time does not count",
  times(
    [
      start,
      ["todo", "in_progress", at(21, "10:00")],
      ["in_progress", "blocked", at(21, "11:00")],
      ["blocked", "in_progress", at(21, "15:00")],
      ["in_progress", "in_review", at(21, "16:00")],
    ],
    "in_review",
    2,
  ),
  [0, [2], 2, false, 100],
);
check(
  "still working has no score",
  times([start, ["todo", "in_progress", at(23, "17:00")]], "in_progress", 1),
  [25, [], 2, true, null],
);
check(
  "done with no review",
  times(
    [
      start,
      ["todo", "in_progress", at(21, "10:00")],
      ["in_progress", "done", at(21, "13:00")],
    ],
    "done",
    3,
  ),
  [0, [], 3, false, 100],
);
check(
  "never in progress is not known",
  times([start, ["todo", "in_review", at(21, "12:00")]], "in_review", 3),
  [null, [null], null, false, null],
);
check(
  "an unknown start is not guessed",
  times(
    [
      ["in_progress", "in_review", at(21, "12:00")],
      ["in_review", "in_progress", at(21, "13:00")],
      ["in_progress", "in_review", at(21, "14:00")],
    ],
    "in_review",
    3,
  ),
  [null, [null, 1], null, false, null],
);
check("no moves at all", times([], "in_progress", 3), [
  null,
  [],
  null,
  false,
  null,
]);
check("a score is never below 0", scoreOf(1, 50, 9), 0);
check("hours in words", [3.34, 0.75, 2, 0].map(hoursLabel), [
  "3h 20m",
  "45m",
  "2h",
  "0m",
]);

console.log("\n3. One person\n");
const task = (reviews, given, took, score, status = "done") => ({
  waited: 1,
  reviews,
  took,
  working: false,
  score,
  given,
  status,
});
const all = summary([
  task([4], 5, 4, 100),
  task([4, 2], 3, 6, 40),
  task([2], null, 2, null),
  task([], 3, null, null, "todo"),
]);
check(
  "average of the tasks",
  [all.score, all.tasks, all.done, all.counted, all.given, all.took],
  [70, 4, 3, 2, 8, 10],
);
check("reviews per handed in task", Number(all.reviews.toFixed(2)), 1.33);
check("nobody has a score from nothing", summary([]).score, null);

console.log("\n4. The database\n");
const { db } = await openPortalDb("memory://");
const id = (n) => `d0f00000-0000-4000-8000-00000000000${n}`;
for (const [n, name, role] of [
  [1, "Boss", "owner"],
  [2, "Dev", "member"],
]) {
  await db.query("select dev.add_account($1)", [
    JSON.stringify({
      id: id(n),
      email: `${name}@check.test`.toLowerCase(),
      password: "x".repeat(12),
      app_metadata: { role },
      user_metadata: { full_name: name },
    }),
  ]);
}
await db.query("update public.app_profiles set tab_access = $2 where id = $1", [
  id(2),
  JSON.stringify({ projects: "write" }),
]);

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
const [{ id: person }] = (
  await db.query(
    "insert into public.app_work_people (name, sort, profile_id) values ('Dev', 9, $1) on conflict (profile_id) do update set name = 'Dev' returning id",
    [id(2)],
  )
).rows;
const [made] = await as(
  id(2),
  "insert into public.app_work_tasks (title, person_id, task_date) values ('Cart', $1, '2026-12-21') returning id",
  [person],
);
const move = (status) =>
  as(
    id(2),
    "update public.app_work_tasks set status = $2 where id = $1 returning id",
    [made.id, status],
  );
await move("in_progress");
await move("in_progress");
await move("in_review");
await db.query(
  "update public.app_work_tasks set title = 'Cart page' where id = $1",
  [made.id],
);
const list =
  "select from_status, to_status, moved_by from public.app_work_task_moves order by id";
const wanted = [
  { from_status: null, to_status: "todo", moved_by: id(2) },
  { from_status: "todo", to_status: "in_progress", moved_by: id(2) },
  { from_status: "in_progress", to_status: "in_review", moved_by: id(2) },
];
check("each change is kept once", (await db.query(list)).rows, wanted);
check("the Super Admin can read them", (await as(id(1), list)).length, 3);
check("others cannot", await as(id(2), list), []);
check(
  "nobody can write them",
  await as(
    id(1),
    "insert into public.app_work_task_moves (task_id, to_status) values ($1, 'done') returning id",
    [made.id],
  ),
  "refused 42501",
);
check(
  "only the Super Admin changes the hours",
  [
    await as(
      id(2),
      "update public.app_people_settings set day_starts = '09:00' where id returning day_starts",
    ),
    await as(
      id(1),
      "update public.app_people_settings set day_starts = '09:00' where id returning day_starts",
    ),
    await as(
      id(1),
      "update public.app_people_settings set day_ends = '08:00' where id returning day_starts",
    ),
  ],
  [[], [{ day_starts: "09:00:00" }], "refused 23514"],
);

console.log("\n5. Tasks from before the report\n");
await db.query("delete from public.app_work_task_moves where true");
const [old] = (
  await db.query(
    "insert into public.app_work_tasks (title, person_id, task_date, status) values ('Old', $1, '2026-12-21', 'in_progress') returning id",
    [person],
  )
).rows;
await db.query("delete from public.app_work_task_moves where true");
const file = readFileSync(
  new URL(
    "../supabase/migrations/202612260002_task_moves.sql",
    import.meta.url,
  ),
  "utf8",
);
await db.exec(
  file.slice(
    file.indexOf("with known as"),
    file.indexOf("-- The hours of a working day"),
  ),
);
check(
  "moves are read from the chat lines",
  (await db.query(list)).rows,
  wanted,
);
check(
  "a task with no known start gets nothing",
  (
    await db.query(
      "select count(*)::int as n from public.app_work_task_moves where task_id = $1",
      [old.id],
    )
  ).rows,
  [{ n: 0 }],
);
await db.query("delete from public.app_work_tasks where id = $1", [made.id]);
check(
  "moves go away with the task",
  (await db.query("select count(*)::int as n from public.app_work_task_moves"))
    .rows,
  [{ n: 0 }],
);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
