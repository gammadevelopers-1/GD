// The Admin role, attendance with an agreed time, and portfolio resources.
// Runs on a throwaway database.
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

const id = (n) => `ad000000-0000-4000-8000-00000000000${n}`;
const [BOSS, ADMIN, LIMITED, MEMBER, LEAVER] = [1, 2, 3, 4, 5].map(id);
const ALL = Object.fromEntries(
  [
    "projects",
    "planning",
    "finances",
    "portfolio",
    "documents",
    "sales_today",
    "sales_campaigns",
    "confidential",
    "employees",
    "performance",
  ].map((key) => [key, "write"]),
);
const set = (account, values) =>
  db.query(
    `update public.app_profiles set ${Object.keys(values)
      .map((key, index) => `${key} = $${index + 2}`)
      .join(", ")} where id = $1`,
    [
      account,
      ...Object.values(values).map((value) =>
        value && typeof value === "object" ? JSON.stringify(value) : value,
      ),
    ],
  );

for (const [account, name, role] of [
  [BOSS, "Boss", "owner"],
  [ADMIN, "Admin", "member"],
  [LIMITED, "Limited", "member"],
  [MEMBER, "Member", "member"],
  [LEAVER, "Leaver", "member"],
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

// Runs as that account, the way the live API does. Errors come back as text.
async function as(user, sql, values = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user, role: "authenticated" }),
      ]);
      await tx.exec("set local role authenticated");
      const { rows } = await tx.query(sql, values);
      return rows;
    });
  } catch (error) {
    return `refused ${error.code}`;
  }
}
const one = async (...args) => {
  const rows = await as(...args);
  return typeof rows === "string" ? rows : Object.values(rows[0] ?? {})[0];
};
const count = (user, table) =>
  one(user, `select count(*)::int from public.${table}`);
const rowsOf = async (...args) => {
  const rows = await as(...args);
  return typeof rows === "string" ? rows : rows.length;
};
const REFUSED = "refused 42501";

console.log("\n1. Making an Admin");
const makeAdmin = (account, tabs) =>
  rowsOf(
    BOSS,
    "update public.app_profiles set role = 'owner', member_type = 'admin', tab_access = $2, job_title = 'Manager' where id = $1 returning id",
    [account, JSON.stringify(tabs)],
  );
check("the Super Admin makes one", await makeAdmin(ADMIN, ALL), 1);
check(
  "one with only projects and confidential",
  await makeAdmin(LIMITED, { projects: "write", confidential: "write" }),
  1,
);
check(
  "every tab is kept",
  await one(
    BOSS,
    "select tab_access = $2::jsonb from public.app_profiles where id = $1",
    [ADMIN, JSON.stringify(ALL)],
  ),
  true,
);
await set(MEMBER, { tab_access: { projects: "read", confidential: "write" } });
check(
  "a member never gets Confidential",
  await one(BOSS, "select tab_access from public.app_profiles where id = $1", [
    MEMBER,
  ]),
  { projects: "read" },
);
check(
  "an Admin is always saved as an owner",
  await rowsOf(
    BOSS,
    "update public.app_profiles set member_type = 'admin' where id = $1 returning id",
    [MEMBER],
  ),
  "refused 23514",
);
check(
  "counts as an owner, but is not the Super Admin",
  await as(ADMIN, "select private.is_owner() o, private.is_super_admin() s"),
  [{ o: true, s: false }],
);

console.log("\n2. Accounts stay with the Super Admin");
for (const [name, sql] of [
  ["role", "role = 'owner'"],
  ["access", `tab_access = '{"finances":"write"}'`],
  ["deactivate", "is_active = false"],
  ["archive", "archived_at = now()"],
  ["email", "email = 'new@check.test'"],
  ["sales setup", "sales_setup = true"],
])
  check(
    `an Admin cannot change: ${name}`,
    await rowsOf(
      ADMIN,
      `update public.app_profiles set ${sql} where id = $1 returning id`,
      [MEMBER],
    ),
    REFUSED,
  );
check(
  "an Admin cannot become the Super Admin",
  await rowsOf(
    ADMIN,
    "update public.app_profiles set member_type = 'user' where id = $1 returning id",
    [ADMIN],
  ),
  REFUSED,
);
check(
  "an Admin cannot give themselves more",
  await rowsOf(
    LIMITED,
    "update public.app_profiles set tab_access = $2 where id = $1 returning id",
    [LIMITED, JSON.stringify(ALL)],
  ),
  REFUSED,
);
check(
  "an Admin cannot add a person",
  await rowsOf(
    ADMIN,
    "insert into public.app_profiles (id, full_name, role) values ($1, 'New', 'member') returning id",
    [id(9)],
  ),
  REFUSED,
);
for (const [name, sql] of [
  ["delete a person", `app_force_delete_team_member('${LEAVER}')`],
  ["see who is signed in", "app_all_sessions()"],
  ["sign a person out", `app_revoke_user_sessions('${MEMBER}')`],
  ["give Sales", `app_sales_set_access('${MEMBER}', true, true, true)`],
  ["see the Sales access list", "app_sales_team()"],
])
  check(
    `an Admin cannot ${name}`,
    await rowsOf(ADMIN, `select * from public.${sql}`),
    REFUSED,
  );
check(
  "an Admin can write a job title and phone",
  await rowsOf(
    ADMIN,
    "update public.app_profiles set job_title = 'Developer', phone = '0300 1234567' where id = $1 returning id",
    [MEMBER],
  ),
  1,
);
check(
  "a member still changes their own name",
  (await rowsOf(
    MEMBER,
    "update public.app_profiles set first_name = 'Mem' where id = $1 returning id",
    [MEMBER],
  )) !== REFUSED,
  true,
);
check(
  "the Super Admin deletes a person",
  await rowsOf(BOSS, `select public.app_force_delete_team_member('${LEAVER}')`),
  1,
);

console.log("\n3. An Admin only opens the tabs that are on");
const secret = (user) =>
  rowsOf(
    user,
    "select * from public.app_confidential_save(null, 'Bank', array[]::text[], 'pin 1234')",
  );
check("Confidential, with the tab", await secret(ADMIN), 1);
check("Confidential, for a member", await secret(MEMBER), REFUSED);
await db.query(
  "insert into public.app_employment_private (profile_id, salary_amount) values ($1, 100), ($2, 200)",
  [MEMBER, LIMITED],
);
check(
  "pay details: all, only their own, only their own",
  [
    await count(ADMIN, "app_employment_private"),
    await count(LIMITED, "app_employment_private"),
    await count(MEMBER, "app_employment_private"),
  ],
  [2, 1, 1],
);
check(
  "an Admin without Employees cannot change pay",
  await rowsOf(
    LIMITED,
    "update public.app_employment_private set salary_amount = 999 returning profile_id",
  ),
  0,
);
const project = (
  await as(
    BOSS,
    "insert into public.app_work_projects (name) values ('Site') returning id",
  )
)[0]?.id;
const seesProject = (user) =>
  rowsOf(user, "select id from public.app_work_projects where id = $1", [
    project,
  ]);
check(
  "projects: every one for an Admin with the tab",
  [await seesProject(ADMIN), await seesProject(LIMITED)],
  [1, 1],
);
await makeAdmin(LIMITED, { finances: "write" });
check("none without the tab", await seesProject(LIMITED), 0);
check(
  "Confidential is gone with its tab",
  [await secret(LIMITED), await count(LIMITED, "app_confidential")],
  [REFUSED, 0],
);
const sales = (user) => one(user, "select public.app_sales_access() - 'write'");
check("Sales with the tabs", await sales(ADMIN), {
  use: true,
  owner: true,
  setup: true,
  review: true,
});
check("Sales without them", await sales(LIMITED), {
  use: false,
  owner: false,
  setup: false,
  review: false,
});
check(
  "Sales settings are refused without them",
  await rowsOf(LIMITED, "select public.app_sales_options()"),
  REFUSED,
);
check(
  "the Super Admin takes Sales away from an Admin",
  [
    await rowsOf(
      BOSS,
      `select public.app_sales_set_access('${ADMIN}', false, false, false)`,
    ),
    (await sales(ADMIN)).use,
  ],
  [1, false],
);

console.log("\n4. The agreed time");
const late = async (came, from) =>
  (await db.query("select private.minutes_late($1, $2) as n", [came, from]))
    .rows[0].n;
const day = async (back) =>
  (
    await db.query("select (private.pakistan_today() - $1::int)::text as day", [
      back,
    ])
  ).rows[0].day;
check(
  "10:00 is on time, 10:00:59 too, 10:01 is late, 11:05 is 65 minutes",
  [
    await late("2026-12-28 10:00:00+05", "10:00"),
    await late("2026-12-28 10:00:59+05", "10:00"),
    await late("2026-12-28 10:01:00+05", "10:00"),
    await late("2026-12-28 11:05:00+05", "10:00"),
  ],
  [0, 0, 1, 65],
);
check(
  "earlier is on time, no time is never late",
  [
    await late("2026-12-28 08:00:00+05", "10:00"),
    await late("2026-12-28 15:00:00+05", null),
  ],
  [0, 0],
);
const from = (user, time) =>
  rowsOf(
    user,
    "update public.app_employment_private set available_from = $2 where profile_id = $1 returning profile_id",
    [MEMBER, time],
  );
check("an Admin with Employees sets it", await from(ADMIN, "10:00"), 1);
check("a person cannot set their own", await from(MEMBER, "13:00"), 0);
await db.query(
  "insert into public.app_attendance (profile_id, day, status, came_at, expected_at) values ($1, private.pakistan_today() - 7, 'present', (private.pakistan_today() - 7) + time '10:30' at time zone 'Asia/Karachi', '10:00')",
  [MEMBER],
);
await rowsOf(MEMBER, "select public.app_mark_attendance('present')");
const expected = async () =>
  (
    await db.query(
      "select expected_at from public.app_attendance where profile_id = $1 order by day",
      [MEMBER],
    )
  ).rows.map((row) => row.expected_at);
check("marking keeps the time of that day", await expected(), [
  "10:00:00",
  "10:00:00",
]);
await from(ADMIN, "12:00");
check("a new time changes today, not old days", await expected(), [
  "10:00:00",
  "12:00:00",
]);
check(
  "the late day is counted",
  await as(
    MEMBER,
    "select present >= 1 as present, late >= 1 as late, available_from from public.app_attendance_totals($1, $1)",
    [await day(7)],
  ),
  [{ present: true, late: true, available_from: "12:00:00" }],
);
check(
  "a person sees only their own days",
  await rowsOf(
    MEMBER,
    "select distinct profile_id from public.app_attendance_totals($1, $1)",
    [await day(0)],
  ),
  1,
);

console.log("\n5. Portfolio resources and tags");
await set(MEMBER, { tab_access: { portfolio: "write" } });
const item = await one(
  MEMBER,
  "insert into public.app_portfolio (name, links, link_titles) values ('Shop', 'https://kutshot.com/a', '{\"https://kutshot.com/a\":\"Happy client\"}') returning id",
);
check("links are saved with the project", typeof item, "string");
check(
  "any file, with the name of who added it",
  await as(
    MEMBER,
    "insert into public.app_portfolio_shots (item_id, path, name, type) values ($1, $2, 'Testimonial.pdf', 'application/pdf') returning added_by, added_by_name <> '' as named",
    [item, `portfolio/${MEMBER}/${id(8)}-a.pdf`],
  ),
  [{ added_by: MEMBER, named: true }],
);
await set(MEMBER, { tab_access: { portfolio: "read" } });
check(
  "read only cannot change the links",
  await rowsOf(
    MEMBER,
    "update public.app_portfolio set links = '' returning id",
  ),
  0,
);
check(
  "Salaries and Operations are there to pick",
  await one(
    BOSS,
    "select count(*)::int from public.app_company_tags where name in ('Salaries', 'Operations')",
  ),
  2,
);

console.log(`\n${pass} passed, ${fail} failed`);
await db.close();
process.exit(fail ? 1 : 0);
