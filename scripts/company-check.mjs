// Who can open Planning, Finances, Portfolio and Documents, and the money sums.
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

const id = (n) => `d0f00000-0000-4000-8000-00000000000${n}`;
const [OWNER, NONE, READER, WRITER] = [1, 2, 3, 4].map(id);
const KEYS = ["planning", "finances", "portfolio", "documents"];
for (const [account, name, role, level] of [
  [OWNER, "Boss", "owner", null],
  [NONE, "None", "member", null],
  [READER, "Reader", "member", "read"],
  [WRITER, "Writer", "member", "write"],
]) {
  await db.query("select dev.add_account($1)", [
    JSON.stringify({
      id: account,
      email: `${name}@check.test`.toLowerCase(),
      password: "x".repeat(12),
      app_metadata: { role },
      user_metadata: { full_name: name },
    }),
  ]);
  if (level)
    await db.query(
      "update public.app_profiles set tab_access = $2 where id = $1",
      [
        account,
        JSON.stringify(Object.fromEntries(KEYS.map((key) => [key, level]))),
      ],
    );
}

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

const file = (folder, account, n) => `${folder}/${account}/${id(n)}-a.png`;
const putFile = (user, path) =>
  one(
    user,
    "insert into storage.objects (bucket_id, name) values ('app-company-files', $1) returning name",
    [path],
  );

console.log("\n1. Adding, per person");
const ADDS = {
  app_plan_cards:
    "insert into public.app_plan_cards (title, week) values ('Card', '2026-12-21') returning id",
  app_money:
    "insert into public.app_money (kind, title, amount, day) values ('income', 'Client', 100, '2026-12-01') returning id",
  app_portfolio:
    "insert into public.app_portfolio (name) values ('Site') returning id",
  app_company_tags:
    "insert into public.app_company_tags (name) values ('Tax') returning name",
  app_company_documents: `insert into public.app_company_documents (title, path, name) values ('Lease', '${file("documents", OWNER, 1)}', 'a.pdf') returning id`,
};
const made = {};
for (const [table, sql] of Object.entries(ADDS)) {
  check(`${table}: no tab`, await one(NONE, sql), "refused 42501");
  check(`${table}: read only`, await one(READER, sql), "refused 42501");
  made[table] = await one(OWNER, sql);
  check(`${table}: Super Admin adds`, typeof made[table], "string");
  check(
    `${table}: no tab sees none, read and write see it`,
    [
      await count(NONE, table),
      (await count(READER, table)) > 0,
      (await count(WRITER, table)) > 0,
    ],
    [0, true, true],
  );
}

console.log("\n2. Changing and deleting");
const rename = (user) =>
  as(
    user,
    "update public.app_plan_cards set title = 'New', week = null, position = 2.5 where id = $1 returning title",
    [made.app_plan_cards],
  );
check("no tab cannot change a card", await rename(NONE), []);
check("read only cannot change a card", await rename(READER), []);
check("write can", await rename(WRITER), [{ title: "New" }]);
check(
  "a week starts on Monday",
  await one(
    OWNER,
    "insert into public.app_plan_cards (title, week) values ('x', '2026-12-22')",
  ),
  "refused 23514",
);
for (const table of ["app_plan_cards", "app_money", "app_portfolio"])
  check(
    `${table}: read only cannot delete`,
    await as(READER, `delete from public.${table} where id = $1 returning id`, [
      made[table],
    ]),
    [],
  );

console.log("\n3. Money");
for (const [kind, amount, day] of [
  ["income", 1000000, "2026-12-05"],
  ["expense", 1200000, "2026-12-31"],
  ["income", 500000, "2026-11-30"],
  ["expense", 50000, "2027-01-01"],
  ["pending", 300000, "2026-12-10"],
])
  await as(
    OWNER,
    "insert into public.app_money (kind, title, amount, day) values ($1, 't', $2, $3)",
    [kind, amount, day],
  );
const totals = async (user, month) => {
  const [row] = await as(user, "select * from public.app_money_totals($1)", [
    month,
  ]);
  return [row.balance, row.pending, row.earned, row.spent].map(Number);
};
check(
  "December: pending is counted on its own",
  await totals(OWNER, "2026-12-01"),
  [250100, 300000, 1000100, 1200000],
);
check(
  "November",
  await totals(OWNER, "2026-11-01"),
  [250100, 300000, 500000, 0],
);
check(
  "someone without the tab gets zeros",
  await totals(NONE, "2026-12-01"),
  [0, 0, 0, 0],
);
check(
  "nothing and less than nothing are refused",
  await one(
    OWNER,
    "insert into public.app_money (kind, title, amount, day) values ('income', 't', 0, '2026-12-01')",
  ),
  "refused 23514",
);

console.log("\n3b. Dollars and rupees");
const addMoney = (user, kind, amount, currency, day, tags = []) =>
  one(
    user,
    "insert into public.app_money (kind, title, amount, currency, day, tags) values ($1, 'c', $2, $3, $4, $5) returning amount::text",
    [kind, amount, currency, day, tags],
  );
check(
  "dollars with cents",
  await addMoney(WRITER, "income", 1200.5, "USD", "2026-12-06", ["Shop"]),
  "1200.50",
);
check(
  "only dollars and rupees",
  await addMoney(WRITER, "income", 5, "EUR", "2026-12-06"),
  "refused 23514",
);
const sums = async (user, first, last, tag = null) =>
  (
    await as(
      user,
      "select kind, currency, in_range, total::float from public.app_money_sums($1, $2, $3) order by 1, 2, 3",
      [first, last, tag],
    )
  ).map((row) => Object.values(row).join(" "));
check(
  "added up by currency, inside and outside the days",
  await sums(READER, "2026-12-01", "2026-12-30"),
  [
    "expense PKR false 1250000",
    "income PKR false 500000",
    "income PKR true 1000100",
    "income USD true 1200.5",
    "pending PKR true 300000",
  ],
);
check("one tag on its own", await sums(READER, null, null, "Shop"), [
  "income USD true 1200.5",
]);
check("nothing for someone without the tab", await sums(NONE, null, null), []);
const setRate = (user) =>
  as(
    user,
    "update public.app_money_settings set rate = 280, start_usd = 500 where only_row returning rate::float, start_usd::float",
  );
check("write changes the rate and the start", await setRate(WRITER), [
  { rate: 280, start_usd: 500 },
]);
check("read only does not", await setRate(READER), []);
check(
  "no tab does not even see it",
  await as(NONE, "select * from public.app_money_settings"),
  [],
);

console.log("\n3c. Quarters, weeks and days");
const plan = (user, span, week, title = span) =>
  one(
    user,
    "insert into public.app_plan_cards (title, span, week, priority) values ($1, $2, $3, 'red') returning id",
    [title, span, week],
  );
const planned = async (user, span) =>
  (
    await as(
      user,
      "select title from public.app_plan_cards where span = $1 order by title",
      [span],
    )
  ).map((row) => row.title);
await plan(OWNER, "quarter", "2027-01-01");
check(
  "a quarter starts on its first day",
  await plan(OWNER, "quarter", "2027-02-01"),
  "refused 23514",
);
check(
  "everyone with the tab sees the quarters",
  await planned(READER, "quarter"),
  ["quarter"],
);
const bossDay = await plan(OWNER, "day", "2026-12-30", "Call the bank");
await plan(WRITER, "day", "2026-12-30", "Fix the build");
check(
  "a day is only for the one who wrote it",
  [
    await planned(OWNER, "day"),
    await planned(WRITER, "day"),
    await planned(READER, "day"),
  ],
  [["Call the bank"], ["Fix the build"], []],
);
check(
  "nobody else changes or deletes it",
  [
    await as(
      WRITER,
      "update public.app_plan_cards set title = 'x' where id = $1 returning id",
      [bossDay],
    ),
    await as(
      WRITER,
      "delete from public.app_plan_cards where id = $1 returning id",
      [bossDay],
    ),
  ],
  [[], []],
);
check(
  "only red, yellow or nothing",
  await one(
    OWNER,
    "insert into public.app_plan_cards (title, priority) values ('x', 'blue')",
  ),
  "refused 23514",
);
const sprintCard = await plan(OWNER, "week", "2026-12-28", "Ship it");
const putOnDay = (user, span = "day") =>
  one(
    user,
    "insert into public.app_plan_cards (title, span, week, from_card) values ('Ship it', $1, '2026-12-28', $2) returning id",
    [span, sprintCard],
  );
const onMyDay = await putOnDay(OWNER);
check(
  "a card of the week goes on a day once",
  await putOnDay(OWNER),
  "refused 23505",
);
check(
  "each person puts it on their own day",
  String(await putOnDay(WRITER)).startsWith("refused"),
  false,
);
check(
  "only a day comes from the week",
  await putOnDay(OWNER, "week"),
  "refused 23514",
);
await one(
  OWNER,
  "delete from public.app_plan_cards where id = $1 returning id",
  [sprintCard],
);
check(
  "the day stays when the week card is deleted",
  await as(
    OWNER,
    "select title, from_card from public.app_plan_cards where id = $1",
    [onMyDay],
  ),
  [{ title: "Ship it", from_card: null }],
);
const nameWeek = (user, span = "week") =>
  one(
    user,
    "insert into public.app_plan_names (span, starts, name) values ($1, '2026-12-28', 'Launch week') on conflict (span, starts) do update set name = excluded.name returning name",
    [span],
  );
check("a week gets a name", await nameWeek(WRITER), "Launch week");
check("read only cannot name one", await nameWeek(READER), "refused 42501");
check("a day has no name", await nameWeek(OWNER, "day"), "refused 23514");

console.log("\n4. The demo login");
const site = made.app_portfolio;
const saveLogin = (user, text) =>
  one(user, "select public.app_portfolio_login_save($1, $2)", [site, text]);
const login = (user) =>
  one(user, "select public.app_portfolio_login($1)", [site]);
const secrets = async () =>
  (await db.query("select count(*)::int as n from vault.secrets")).rows[0].n;
const before = await secrets();
check("read only cannot save", await saveLogin(READER, "x"), "refused 42501");
await saveLogin(OWNER, "demo@site.test\nabc123\n");
check("read opens it", await login(READER), "demo@site.test\nabc123");
check("no tab does not", await login(NONE), "refused 42501");
check(
  "it is not in the table",
  JSON.stringify(
    (await db.query("select * from public.app_portfolio")).rows,
  ).includes("abc123"),
  false,
);
check(
  "nobody can point it at another secret",
  await one(
    OWNER,
    "update public.app_portfolio set login_id = gen_random_uuid() where id = $1",
    [site],
  ),
  "refused 42501",
);
await saveLogin(WRITER, "second");
check("a change keeps one secret", (await secrets()) - before, 1);
await saveLogin(OWNER, "  ");
check(
  "empty removes it",
  [await login(OWNER), (await secrets()) - before],
  [null, 0],
);
await saveLogin(OWNER, "third");
await as(
  OWNER,
  "insert into public.app_portfolio_shots (item_id, path, name) values ($1, $2, 'a.png')",
  [site, file("portfolio", OWNER, 2)],
);
await as(OWNER, "delete from public.app_portfolio where id = $1", [site]);
check(
  "deleting the project takes its login and pictures",
  [(await secrets()) - before, await count(OWNER, "app_portfolio_shots")],
  [0, 0],
);

console.log("\n5. Tags");
const names = async () =>
  (
    await as(
      OWNER,
      "select name from public.app_company_tags order by created_at",
    )
  ).map((row) => row.name);
check("his six are there, then his own", await names(), [
  "Employee",
  "Client",
  "Legal",
  "Bank",
  "Salaries",
  "Operations",
  "Tax",
]);
check(
  "tax and Tax are the same",
  await one(OWNER, "insert into public.app_company_tags (name) values ('tax')"),
  "refused 23505",
);
const document = made.app_company_documents;
await as(
  WRITER,
  "update public.app_company_documents set tags = array['Legal', 'Tax'] where id = $1",
  [document],
);
check(
  "read only cannot delete a tag",
  await one(READER, "select public.app_company_tag_delete('Tax')"),
  "refused 42501",
);
await as(OWNER, "select public.app_company_tag_delete('Tax')");
check(
  "a deleted tag comes off, the document stays",
  await one(
    OWNER,
    "select tags from public.app_company_documents where id = $1",
    [document],
  ),
  ["Legal"],
);
check("and is gone from the list", (await names()).includes("Tax"), false);

console.log("\n6. Files");
const lease = file("documents", OWNER, 1);
check("Super Admin uploads", await putFile(OWNER, lease), lease);
check(
  "no tab and read only do not",
  [
    await putFile(NONE, file("documents", NONE, 3)),
    await putFile(READER, file("documents", READER, 3)),
  ],
  ["refused 42501", "refused 42501"],
);
check(
  "not into someone else's folder, not outside the two folders",
  [
    await putFile(WRITER, file("documents", OWNER, 4)),
    await putFile(WRITER, file("other", WRITER, 4)),
  ],
  ["refused 42501", "refused 42501"],
);
const files = (user) =>
  one(
    user,
    "select count(*)::int from storage.objects where bucket_id = 'app-company-files'",
  );
check(
  "only people with the tab open them",
  [await files(NONE), await files(READER), await files(OWNER)],
  [0, 1, 1],
);
await db.query(
  `update public.app_profiles set tab_access = '{"portfolio": "write"}' where id = $1`,
  [WRITER],
);
check("Portfolio alone does not open Documents", await files(WRITER), 0);

console.log("\n7. Projects are tags");
const projectTags = async (user) =>
  (await as(user, "select * from public.app_project_tags()")).map(
    (row) => row.app_project_tags,
  );
const [{ id: shop }] = (
  await db.query(
    "insert into public.app_work_projects (name) values ('Shop'), ('Bank app') returning id",
  )
).rows;
check("every project is one", await projectTags(READER), ["Bank app", "Shop"]);
check("not for someone without the tabs", await projectTags(NONE), []);
await db.query(
  "update public.app_work_projects set name = 'Store' where id = $1",
  [shop],
);
check(
  "a renamed project keeps its amounts",
  [
    await sums(OWNER, null, null, "Store"),
    await sums(OWNER, null, null, "Shop"),
  ],
  [["income USD true 1200.5"], []],
);
await db.query("delete from public.app_work_projects where id = $1", [shop]);
check(
  "a deleted one stays as a tag where it is used",
  [await projectTags(OWNER), (await names()).includes("Store")],
  [["Bank app"], true],
);
await as(OWNER, "select public.app_company_tag_delete('Store')");
check(
  "deleting a tag takes it off the amounts",
  [await sums(OWNER, null, null, "Store"), (await names()).includes("Store")],
  [[], false],
);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
