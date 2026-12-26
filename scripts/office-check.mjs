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
check(
  "a client cannot mark them",
  await as(CLIENT, "select public.app_announcement_read()"),
  "refused 42501",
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
