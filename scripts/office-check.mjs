// Announcements and the Confidential tab. Runs on a throwaway database.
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
const [OWNER, DEV, GONE, CLIENT] = [1, 2, 3, 4].map(id);
for (const [account, name, role] of [
  [OWNER, "Boss", "owner"],
  [DEV, "Dev", "member"],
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
await db.query(
  "update public.app_profiles set created_at = now() - interval '1 year' where id <> $1",
  [GONE],
);
await db.query(
  "update public.app_profiles set is_active = false, archived_at = now() where id = $1",
  [GONE],
);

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
const one = async (sql, values) => (await db.query(sql, values)).rows;

console.log("1. Announcements\n");
const add =
  "insert into public.app_announcements (body) values ($1) returning id, body, created_by, created_at";
const [first] = await as(OWNER, add, ["25th of December is off"]);
check("the Super Admin writes one", first.body, "25th of December is off");
check("nobody else can", await as(DEV, add, ["Free lunch"]), "refused 42501");
check("not empty", await as(OWNER, add, ["   "]), "refused 23514");
const waiting = "select body from public.app_announcements_new()";
check("it waits for the team", await as(DEV, waiting), [
  { body: "25th of December is off" },
]);
check("not for the writer", await as(OWNER, waiting), []);
check("not for someone who left", await as(GONE, waiting), []);
check("not for a client", await as(CLIENT, waiting), []);
check(
  "a client cannot read them",
  await as(CLIENT, "select body from public.app_announcements"),
  [],
);
check(
  "one alert each",
  await one(
    "select profile_id, kind, body from public.app_notifications where kind = 'announcement'",
  ),
  [{ profile_id: DEV, kind: "announcement", body: "25th of December is off" }],
);
const [second] = await as(OWNER, add, ["Office moves on Monday"]);
await as(DEV, "select public.app_announcement_read($1)", [first.id]);
check("read once, gone for good", await as(DEV, waiting), [
  { body: "Office moves on Monday" },
]);
check(
  "its alert is read too",
  await one(
    "select read_at is not null as read from public.app_notifications where kind = 'announcement' order by body",
  ),
  [{ read: true }, { read: false }],
);
check(
  "the Super Admin sees who read it",
  (
    await as(
      OWNER,
      "select * from public.app_announcement_reads where announcement_id = $1",
      [first.id],
    )
  ).length,
  2,
);
check(
  "others only see their own",
  (await as(DEV, "select * from public.app_announcement_reads")).length,
  1,
);
await as(CLIENT, "select public.app_announcement_read($1)", [first.id]);
check(
  "a client cannot mark one that is not theirs",
  await one(
    "select 1 from public.app_announcement_reads where profile_id = $1",
    [CLIENT],
  ),
  [],
);
await as(DEV, "select public.app_announcement_read()");
check("read all", await as(DEV, waiting), []);
check(
  "a member cannot delete one",
  await as(
    DEV,
    "delete from public.app_announcements where id = $1 returning id",
    [second.id],
  ),
  [],
);
await as(OWNER, "delete from public.app_announcements where id = $1", [
  second.id,
]);
check(
  "its alert goes with it",
  (
    await one(
      "select 1 from public.app_notifications where kind = 'announcement'",
    )
  ).length,
  1,
);
await db.query(
  "update public.app_profiles set created_at = now() where id = $1",
  [DEV],
);
await db.query("delete from public.app_announcement_reads where true");
check("someone new does not get old ones", await as(DEV, waiting), []);

console.log("\n1b. Who gets it and for how long\n");
await db.query("delete from public.app_announcements where true");
await db.query("delete from public.app_notifications where true");
await db.query(
  "update public.app_profiles set created_at = now() - interval '1 year' where id = $1",
  [DEV],
);
const [{ id: shop }] = await one(
  "insert into public.app_work_projects (name) values ('Shop') returning id",
);
const NEWCOMER = id(5);
await db.query("select dev.add_account($1)", [
  JSON.stringify({
    id: NEWCOMER,
    email: "second@check.test",
    password: "x".repeat(12),
    app_metadata: { role: "client" },
    user_metadata: { full_name: "Second Client" },
  }),
]);
await as(
  OWNER,
  "insert into public.app_work_project_clients (project_id, client_id) values ($1, $2)",
  [shop, CLIENT],
);
await db.query("delete from public.app_notifications where true");
const day = async (days) =>
  (await one("select (private.today() + $1::int)::text as day", [days]))[0].day;
const send = async (
  user,
  { target = null, body, team = false, clients = false, people = [], days },
) =>
  as(
    user,
    "select * from public.app_announcement_save($1, $2, $3, $4, $5, $6, $7)",
    [
      target,
      body,
      team,
      clients,
      people,
      await day(days ? days[0] : 0),
      days ? await day(days[1]) : null,
    ],
  );
const mine = async (user) =>
  (
    await as(
      user,
      "select body from public.app_announcements order by created_at",
    )
  ).map((row) => row.body);
const idOf = async (body) =>
  (
    await one("select id from public.app_announcements where body = $1", [body])
  )[0].id;
const told = async () =>
  (
    await one(
      "select profile_id, href from public.app_notifications where kind = 'announcement'",
    )
  ).map((row) => [row.profile_id, row.href.split("#")[0]]);

check(
  "a member cannot send one",
  await send(DEV, { body: "x", team: true }),
  "refused 42501",
);
check(
  "somebody has to get it",
  await send(OWNER, { body: "x" }),
  "refused P0001",
);
check(
  "the last day is not before the first",
  await send(OWNER, { body: "x", team: true, days: [2, 1] }),
  "refused P0001",
);
check(
  "all clients: the one on a project gets the email",
  await send(OWNER, { body: "Eid holidays", clients: true, days: [0, 3] }),
  [{ email: "client@check.test", client: true }],
);
check("and the alert", await told(), [[CLIENT, "/portal"]]);
check(
  "only the client sees it, not the team or a client without a project",
  [await mine(CLIENT), await mine(DEV), await mine(NEWCOMER)],
  [["Eid holidays"], [], []],
);
check("it is not waiting for the team", await as(DEV, waiting), []);
await as(CLIENT, "select public.app_announcement_read()");
check(
  "the client has read it",
  await one(
    "select profile_id from public.app_announcement_reads where profile_id = $1",
    [CLIENT],
  ),
  [{ profile_id: CLIENT }],
);
await send(OWNER, { body: "Later", clients: true, days: [2, 4] });
await send(OWNER, { body: "Over", clients: true, days: [-3, -1] });
check("only between its days", await mine(CLIENT), ["Eid holidays"]);
check(
  "one person picked by name",
  await send(OWNER, { body: "Only Dev", people: [DEV], days: [0, 0] }),
  [{ email: "dev@check.test", client: false }],
);
check("they see it", await as(DEV, waiting), [{ body: "Only Dev" }]);
const today = "select body from public.app_announcements_today()";
await as(DEV, "select public.app_announcement_read()");
check(
  "after reading it stays on the dashboard until its last day",
  [await as(DEV, waiting), await as(DEV, today)],
  [[], [{ body: "Only Dev" }]],
);
check(
  "the dashboard shows only what is for you, today",
  [await as(CLIENT, today), await as(OWNER, today), await as(GONE, today)],
  [[{ body: "Eid holidays" }], [], []],
);
check(
  "an edit emails only the people added",
  await send(OWNER, {
    target: await idOf("Only Dev"),
    body: "Dev and client",
    people: [DEV, CLIENT],
    days: [0, 1],
  }),
  [{ email: "client@check.test", client: true }],
);
check(
  "the new words show for both",
  [await mine(DEV), await mine(CLIENT)],
  [["Dev and client"], ["Eid holidays", "Dev and client"]],
);
await send(OWNER, {
  target: await idOf("Dev and client"),
  body: "Dev and client",
  people: [CLIENT],
});
check("someone taken off sees nothing", await mine(DEV), []);
check(
  "and their alert is gone",
  (await told()).filter(([who]) => who === DEV),
  [],
);

console.log("\n2. Confidential\n");
const save = "select public.app_confidential_save($1, $2, $3, $4) as id";
const [{ id: bank }] = await as(OWNER, save, [
  null,
  "Bank login",
  null,
  "user: gamma\npass: 1234",
]);
const open = "select public.app_confidential_open($1) as value";
check("the value comes back", await as(OWNER, open, [bank]), [
  { value: "user: gamma\npass: 1234" },
]);
check(
  "the table only holds the title",
  Object.keys(
    (await as(OWNER, "select * from public.app_confidential"))[0],
  ).includes("value"),
  false,
);
for (const [who, user] of [
  ["a member", DEV],
  ["a client", CLIENT],
]) {
  check(
    `${who} sees nothing`,
    await as(user, "select * from public.app_confidential"),
    [],
  );
  check(`${who} cannot open it`, await as(user, open, [bank]), "refused 42501");
  check(
    `${who} cannot save`,
    await as(user, save, [null, "x", null, "y"]),
    "refused 42501",
  );
}
check(
  "no value, no save",
  await as(OWNER, save, [null, "Empty", null, " "]),
  "refused P0001",
);
check(
  "no title, no save",
  await as(OWNER, save, [null, " ", null, "x"]),
  "refused P0001",
);
check(
  "nobody writes the table by hand",
  await as(
    OWNER,
    "update public.app_confidential set title = 'x' where id = $1",
    [bank],
  ),
  "refused 42501",
);
await as(OWNER, save, [bank, "Main bank", null, null]);
check("a new title keeps the value", await as(OWNER, open, [bank]), [
  { value: "user: gamma\npass: 1234" },
]);
await as(OWNER, save, [bank, "Main bank", null, "new"]);
check("the value can change", await as(OWNER, open, [bank]), [
  { value: "new" },
]);

console.log("\n3. Tags\n");
const keep = "select public.app_confidential_tag_save($1, $2)";
const drop = "select public.app_confidential_tag_delete($1)";
const tagsNow = async () =>
  (
    await one("select name from public.app_confidential_tags order by name")
  ).map((row) => row.name);
const onBank = async () =>
  (
    await one("select tags from public.app_confidential where id = $1", [bank])
  )[0].tags;
await as(OWNER, save, [
  bank,
  "Main bank",
  [" Drive247 ", "Bank", "bank", "", "Stripe   live"],
  null,
]);
check("an item keeps its tags, each one once", await onBank(), [
  "Drive247",
  "Bank",
  "Stripe live",
]);
check("new tags are saved", await tagsNow(), [
  "Bank",
  "Drive247",
  "Stripe live",
]);
check("tags do not touch the value", await as(OWNER, open, [bank]), [
  { value: "new" },
]);
await as(OWNER, save, [bank, "Main bank", ["BANK", "drive247"], null]);
check("small or big letters are the same tag", await onBank(), [
  "Bank",
  "Drive247",
]);
check(
  "a tag that is too long",
  await as(OWNER, save, [bank, "Main bank", ["x".repeat(41)], null]),
  "refused P0001",
);
await as(OWNER, keep, [null, "WellPlace"]);
check("a tag on its own", (await tagsNow()).includes("WellPlace"), true);
check(
  "the same tag twice",
  await as(OWNER, keep, [null, "wellplace"]),
  "refused P0001",
);
check("an empty tag", await as(OWNER, keep, [null, " "]), "refused P0001");
await as(OWNER, keep, ["Bank", "Banks"]);
check("a new name shows on the items too", await onBank(), [
  "Banks",
  "Drive247",
]);
check(
  "not the name of another tag",
  await as(OWNER, keep, ["Banks", "Drive247"]),
  "refused P0001",
);
check(
  "a tag that is gone",
  await as(OWNER, keep, ["Bank", "Money"]),
  "refused P0001",
);
await as(OWNER, drop, ["Banks"]);
check("deleting a tag takes it off, the item stays", await onBank(), [
  "Drive247",
]);

console.log("\n4. Search\n");
const search = "select title, in_value from public.app_confidential_search($1)";
await as(OWNER, save, [
  null,
  "Tax number",
  ["Office"],
  "NTN 1234567-8\n50%_off",
]);
const tax = [{ title: "Tax number", in_value: false }];
const inValue = [{ title: "Tax number", in_value: true }];
check("by title", await as(OWNER, search, ["TAX"]), tax);
check("by tag", await as(OWNER, search, ["offic"]), tax);
check("by value", await as(OWNER, search, ["ntn 1234"]), inValue);
check("signs are only signs", await as(OWNER, search, ["%_o"]), inValue);
check("not every value has %%%", await as(OWNER, search, ["%%%"]), []);
check("two letters do not look in values", await as(OWNER, search, ["nt"]), []);
check("nothing typed, nothing found", await as(OWNER, search, [" "]), []);
check(
  "the answer has no value in it",
  Object.keys(
    (
      await as(OWNER, "select * from public.app_confidential_search($1)", [
        "1234567",
      ])
    )[0],
  ),
  ["id", "title", "tags", "in_value"],
);
for (const [who, user] of [
  ["a member", DEV],
  ["a client", CLIENT],
  ["someone who left", GONE],
]) {
  check(
    `${who} cannot search`,
    await as(user, search, ["tax"]),
    "refused 42501",
  );
  check(
    `${who} sees no tags`,
    await as(user, "select * from public.app_confidential_tags"),
    [],
  );
  check(
    `${who} cannot add a tag`,
    await as(user, keep, [null, "x"]),
    "refused 42501",
  );
  check(
    `${who} cannot delete a tag`,
    await as(user, drop, ["Office"]),
    "refused 42501",
  );
}
check(
  "nobody writes tags by hand",
  await as(OWNER, "delete from public.app_confidential_tags where name = $1", [
    "Office",
  ]),
  "refused 42501",
);
await as(OWNER, "delete from public.app_confidential where title = $1", [
  "Tax number",
]);

const secrets = async () => (await one("select 1 from vault.secrets")).length;
check("one saved secret", await secrets(), 1);
await as(OWNER, "delete from public.app_confidential where id = $1", [bank]);
check("deleting removes the secret too", await secrets(), 0);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
