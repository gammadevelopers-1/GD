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

console.log("\n3. Folders\n");
const keep = "select public.app_confidential_folder_save($1, $2, $3) as id";
const drop = "select public.app_confidential_folder_delete($1)";
const made = async (name, parent = null) =>
  (await as(OWNER, keep, [null, name, parent]))[0].id;
const drive = await made("Drive247");
const stripe = await made("Stripe", drive);
const deep = await made("Codes", stripe);
const other = await made("WellPlace");
for (const [who, user] of [
  ["a member", DEV],
  ["a client", CLIENT],
]) {
  check(
    `${who} sees no folders`,
    await as(user, "select * from public.app_confidential_folders"),
    [],
  );
  check(
    `${who} cannot add one`,
    await as(user, keep, [null, "x", null]),
    "refused 42501",
  );
  check(
    `${who} cannot delete one`,
    await as(user, drop, [other]),
    "refused 42501",
  );
}
check(
  "nobody writes folders by hand",
  await as(OWNER, "delete from public.app_confidential_folders where id = $1", [
    other,
  ]),
  "refused 42501",
);
check(
  "the same name twice in one place",
  await as(OWNER, keep, [null, " stripe ", drive]),
  "refused P0001",
);
check(
  "the same name somewhere else is fine",
  typeof (await made("Stripe", other)),
  "string",
);
check(
  "no name, no folder",
  await as(OWNER, keep, [null, " ", null]),
  "refused P0001",
);
check(
  "a folder that is gone",
  await as(OWNER, keep, [null, "x", bank]),
  "refused P0001",
);
check(
  "not inside itself",
  await as(OWNER, keep, [drive, "Drive247", drive]),
  "refused P0001",
);
check(
  "not inside its own folder",
  await as(OWNER, keep, [drive, "Drive247", deep]),
  "refused P0001",
);
await as(OWNER, keep, [drive, "Drive", null]);
await as(OWNER, save, [bank, "Main bank", stripe, null]);
const place = async () =>
  (
    await one(
      "select f.name from public.app_confidential c left join public.app_confidential_folders f on f.id = c.folder_id where c.id = $1",
      [bank],
    )
  )[0].name;
check("an item goes in a folder", await place(), "Stripe");
check(
  "an item cannot go in a folder that is gone",
  await as(OWNER, save, [bank, "Main bank", bank, null]),
  "refused P0001",
);
await as(OWNER, drop, [stripe]);
check("deleting a folder keeps the item, one level up", await place(), "Drive");
check("and keeps its value", await as(OWNER, open, [bank]), [{ value: "new" }]);
check(
  "the folder inside moves up too",
  await one(
    "select parent_id from public.app_confidential_folders where id = $1",
    [deep],
  ),
  [{ parent_id: drive }],
);
await as(OWNER, keep, [deep, "Drive", drive]);
await as(OWNER, drop, [drive]);
check(
  "a folder inside with the same name takes its place",
  await one(
    "select name, parent_id from public.app_confidential_folders where id = $1",
    [deep],
  ),
  [{ name: "Drive", parent_id: null }],
);
await made("WellPlace", deep);
check(
  "a clash is refused, nothing is lost",
  [
    await as(OWNER, drop, [deep]),
    (
      await one(
        "select name from public.app_confidential_folders where id = $1",
        [deep],
      )
    )[0].name,
  ],
  ["refused P0001", "Drive"],
);
check("the item is at the top now", await place(), null);

const secrets = async () => (await one("select 1 from vault.secrets")).length;
check("one saved secret", await secrets(), 1);
await as(OWNER, "delete from public.app_confidential where id = $1", [bank]);
check("deleting removes the secret too", await secrets(), 0);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
