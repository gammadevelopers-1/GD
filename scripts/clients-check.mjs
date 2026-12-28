// What a client can see, and who is in a chat channel. Runs on a throwaway database.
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
const [OWNER, DEV, OTHER, NOCHAT, CLIENT, RIVAL] = [1, 2, 3, 4, 5, 6].map(id);
for (const [account, name, role, tabs] of [
  [OWNER, "Boss", "owner"],
  [DEV, "Dev", "member", { projects: "write", chat: "write" }],
  [OTHER, "Other", "member", { projects: "write", chat: "read" }],
  [NOCHAT, "Nochat", "member", { projects: "read" }],
  [CLIENT, "Carla Client", "client"],
  [RIVAL, "Rival Client", "client"],
]) {
  await db.query("select dev.add_account($1)", [
    JSON.stringify({
      id: account,
      email: `${name.replace(" ", ".")}@check.test`.toLowerCase(),
      password: "x".repeat(12),
      app_metadata: { role },
      user_metadata: { full_name: name },
    }),
  ]);
  if (tabs)
    await db.query(
      "update public.app_profiles set tab_access = $2 where id = $1",
      [account, JSON.stringify(tabs)],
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
const row = async (sql, values) =>
  Object.values((await db.query(sql, values)).rows[0])[0];

const project = (name) =>
  row("insert into public.app_work_projects (name) values ($1) returning id", [
    name,
  ]);
const shop = await project("Shop");
const bank = await project("Bank");
const devPerson = await row(
  "insert into public.app_work_people (name, profile_id) values ('Dev', $1) returning id",
  [DEV],
);
for (const [title, home, status, day] of [
  ["Build the cart", shop, "in_progress", "2026-12-22"],
  ["Waiting for the logo", shop, "blocked", "2026-12-24"],
  ["Move the money", bank, "todo", "2026-12-22"],
])
  await db.query(
    "insert into public.app_work_tasks (title, project_id, person_id, status, task_date, description, expected_hours) values ($1, $2, $3, $4, $5, 'secret note', 4)",
    [title, home, home === shop ? devPerson : null, status, day],
  );

await db.query("delete from public.app_notifications");

const invite = (user, client, home) =>
  one(
    user,
    "insert into public.app_work_project_clients (project_id, client_id) values ($1, $2) returning client_id",
    [home, client],
  );
const work = (user, target = null) =>
  one(user, "select public.app_client_work($1)", [target]);

console.log("\n1. Inviting a client");
check(
  "a member cannot invite one",
  await invite(DEV, CLIENT, shop),
  "refused 42501",
);
check(
  "a client cannot let themselves in",
  await invite(CLIENT, CLIENT, bank),
  "refused 42501",
);
check(
  "before the invite they see nothing",
  (await work(CLIENT)).projects.length,
  0,
);
check("the Super Admin can", await invite(OWNER, CLIENT, shop), CLIENT);
await invite(OWNER, RIVAL, bank);
const hall = await row(
  "select id from public.app_channels where project_id = $1",
  [shop],
);
const bankHall = await row(
  "select id from public.app_channels where project_id = $1",
  [bank],
);

console.log("\n2. What the client sees");
const seen = await work(CLIENT);
check(
  "only their project",
  seen.projects.map((item) => item.name),
  ["Shop"],
);
check(
  "its tasks, without hours, notes or who manages them",
  [...new Set(seen.tasks.map((task) => Object.keys(task).sort().join()))],
  ["code,date,id,person,photo,priority,status,title"],
);
check(
  "asking for another project gives their own",
  (await work(CLIENT, bank)).project,
  shop,
);
check(
  "the Super Admin can preview it",
  (await work(OWNER, shop)).project,
  shop,
);
check("a member cannot", (await work(DEV, shop)).projects, []);
for (const table of [
  "app_work_projects",
  "app_work_tasks",
  "app_work_task_messages",
  "app_work_people",
  "app_team_messages",
  "app_profiles",
  "app_money",
  "app_attendance",
])
  check(
    `no rows from ${table}`,
    await as(CLIENT, `select * from public.${table}`),
    [],
  );
check(
  "one client account, their own",
  (await as(CLIENT, "select id from public.app_client_users")).length,
  1,
);

console.log("\n3. The project chat");
const say = (user, channel, body, files = "[]") =>
  one(
    user,
    "insert into public.app_channel_messages (channel_id, body, files) values ($1, $2, $3) returning author_name",
    [channel, body, files],
  );
const read = async (user, channel) => {
  const rows = await as(
    user,
    "select body from public.app_channel_messages where channel_id = $1 order by created_at",
    [channel],
  );
  return rows.length;
};
const news = async (user) =>
  (
    await db.query(
      "select title, body, kind from public.app_notifications where profile_id = $1 and read_at is null order by created_at",
      [user],
    )
  ).rows;
check(
  "the client writes",
  await say(CLIENT, hall, "Hello team"),
  "Carla Client",
);
check("someone on the project answers", await say(DEV, hall, "Hi"), "Dev");
check(
  "someone not on it cannot write",
  await say(OTHER, hall, "x"),
  "refused 42501",
);
check(
  "another client cannot write",
  await say(RIVAL, hall, "x"),
  "refused 42501",
);
check(
  "who can read it: client, member on it, Super Admin, member not on it, other client",
  await Promise.all(
    [CLIENT, DEV, OWNER, OTHER, RIVAL].map((user) => read(user, hall)),
  ),
  [2, 2, 2, 0, 0],
);
check(
  "the client cannot write in the team chat",
  await one(
    CLIENT,
    "insert into public.app_team_messages (body) values ('x') returning id",
  ),
  "refused 42501",
);
check("the member on the project is told", (await news(DEV)).length, 1);
check("what the alert says", (await news(DEV))[0], {
  title: "Shop client chat",
  body: "Carla Client: Hello team",
  kind: "channel_chat",
});
check("someone not on it is not told", (await news(OTHER)).length, 0);
check(
  "unread shows in the message list",
  (await one(DEV, "select public.app_message_inbox()")).chats.map((chat) => [
    chat.title,
    chat.project,
    chat.unread,
  ]),
  [["Client chat", "Shop", 1]],
);
const here = (user, room, typing = false) =>
  as(user, "select name, online, is_typing from public.app_chat_here($1, $2)", [
    room,
    typing,
  ]);
await here(CLIENT, `channel/${hall}`, true);
check(
  "the team sees the client is typing",
  (await here(DEV, `channel/${hall}`)).find((x) => x.name === "Carla Client"),
  { name: "Carla Client", online: true, is_typing: true },
);
check(
  "the client sees the people on the project only",
  (await here(CLIENT, `channel/${hall}`)).map((x) => x.name),
  ["Boss", "Carla Client", "Dev"],
);
check("the client gets nobody from Team chat", await here(CLIENT, "team"), []);
check(
  "opening the chat clears the alert",
  await one(DEV, "select public.app_chat_read($1)", [`channel/${hall}`]),
  1,
);
check(
  "opening the chat clears the client's alert too",
  await one(CLIENT, "select public.app_chat_read($1)", [`channel/${hall}`]),
  1,
);
check(
  "and it is kept as read",
  await row(
    "select count(*)::int from public.app_channel_reads where reader_id = $1",
    [CLIENT],
  ),
  1,
);

console.log("\n4. Files, emojis, editing");
const file = (channel, user) => `channel/${channel}/${user}/a.png`;
const putFile = (user, path) =>
  one(
    user,
    "insert into storage.objects (bucket_id, name) values ('app-chat-files', $1) returning name",
    [path],
  );
const sees = async (user, path) =>
  (
    await as(
      user,
      "select 1 from storage.objects where bucket_id = 'app-chat-files' and name = $1",
      [path],
    )
  ).length;
check(
  "the client puts a file in their folder",
  await putFile(CLIENT, file(hall, CLIENT)),
  file(hall, CLIENT),
);
check(
  "not in someone else's folder",
  await putFile(CLIENT, file(hall, DEV)),
  "refused 42501",
);
check(
  "not in another project",
  await putFile(CLIENT, file(bankHall, CLIENT)),
  "refused 42501",
);
check(
  "not in Team chat",
  await putFile(CLIENT, `team/${CLIENT}/a.png`),
  "refused 42501",
);
check(
  "Team chat files still work for the team",
  await putFile(DEV, `team/${DEV}/a.png`),
  `team/${DEV}/a.png`,
);
check(
  "view only in chat cannot add a file there",
  await putFile(OTHER, `team/${OTHER}/a.png`),
  "refused 42501",
);
check(
  "who can open it: member on it, member not on it, other client",
  await Promise.all(
    [DEV, OTHER, RIVAL].map((user) => sees(user, file(hall, CLIENT))),
  ),
  [1, 0, 0],
);
check(
  "a message can carry it",
  await say(
    CLIENT,
    hall,
    "",
    JSON.stringify([{ path: file(hall, CLIENT), name: "a.png", size: 4 }]),
  ),
  "Carla Client",
);
const mine = await row(
  "select id from public.app_channel_messages where body = 'Hello team'",
);
const theirs = await row(
  "select id from public.app_channel_messages where body = 'Hi'",
);
const react = (user, message) =>
  one(user, "select public.app_chat_react('channel', $1, '👍')", [message]);
check(
  "the client reacts",
  (await react(CLIENT, theirs))[0].name,
  "Carla Client",
);
check("another client cannot", await react(RIVAL, theirs), "refused P0001");
const edit = (user, message) =>
  one(
    user,
    "select public.app_chat_edit('channel', $1, 'Hello all') is not null",
    [message],
  );
check(
  "the client cannot edit, only delete",
  await edit(CLIENT, mine),
  "refused P0001",
);
check("not someone else's", await edit(CLIENT, theirs), "refused P0001");
const remove = (user, message) =>
  as(user, "select public.app_chat_delete('channel', $1)", [message]);
check(
  "the client cannot delete someone else's",
  await remove(CLIENT, theirs),
  "refused 42501",
);
check(
  "deleting their own takes the alert away",
  [
    typeof (await remove(CLIENT, mine)),
    (await news(OWNER)).filter((item) => item.body.includes("Hello")).length,
  ],
  ["object", 0],
);

console.log("\n5. Team channels");
const save = (user, target, name, people) =>
  one(user, "select public.app_channel_save($1, $2, $3)", [
    target,
    name,
    people,
  ]);
check(
  "a member cannot make one",
  await save(DEV, null, "Mine", [DEV]),
  "refused 42501",
);
check(
  "a client cannot",
  await save(CLIENT, null, "Mine", [CLIENT]),
  "refused 42501",
);
const sales = await save(OWNER, null, "  Sales ", [OWNER, DEV, NOCHAT]);
check("the Super Admin can", typeof sales, "string");
check(
  "the same name twice is refused",
  await save(OWNER, null, "sales", [OWNER]),
  "refused P0001",
);
check(
  "a new person is told they were added",
  (await news(DEV)).filter((item) => item.kind === "channel_people"),
  [
    {
      title: "Sales",
      body: "Boss added you to this channel",
      kind: "channel_people",
    },
  ],
);
check("someone with no chat tab is not", (await news(NOCHAT)).length, 0);
const channels = async (user) =>
  (
    await as(
      user,
      "select name from public.app_channels where project_id is null",
    )
  ).length;
check(
  "who sees it: Super Admin, member in it, member not in it, client",
  await Promise.all([OWNER, DEV, OTHER, CLIENT].map(channels)),
  [1, 1, 0, 0],
);
check("someone in it writes", await say(DEV, sales, "Deal closed"), "Dev");
check(
  "someone not in it cannot",
  await say(OTHER, sales, "x"),
  "refused 42501",
);
check(
  "only people in it are told",
  [(await news(OWNER)).at(-1).body, (await news(OTHER)).length],
  ["Dev: Deal closed", 0],
);
check(
  "names and people can change",
  await save(OWNER, sales, "Hiring", [OTHER]),
  sales,
);
check(
  "who sees it now: the one taken out, the new one",
  [await channels(DEV), await channels(OTHER)],
  [0, 1],
);
check(
  "the one taken out keeps no alert for it",
  (await news(DEV)).filter((item) => item.kind === "channel_people"),
  [],
);
check(
  "view only in chat reads but does not write",
  [await read(OTHER, sales), await say(OTHER, sales, "x")],
  [1, "refused 42501"],
);
const drop = (user, channel) =>
  as(user, "delete from public.app_channels where id = $1 returning id", [
    channel,
  ]);
check("a member cannot delete it", await drop(OTHER, sales), []);
check("a client chat is not deleted here", await drop(OWNER, hall), []);
check("the Super Admin deletes it", (await drop(OWNER, sales)).length, 1);

console.log("\n6. Taking someone out of a chat");
const chatPerson = (user, room, person, allowed) =>
  one(user, "select public.app_chat_person($1, $2, $3)", [
    room,
    person,
    allowed,
  ]);
const teamSay = (user, body) =>
  one(
    user,
    "insert into public.app_team_messages (body) values ($1) returning body",
    [body],
  );
const teamReads = async (user) =>
  (await as(user, "select id from public.app_team_messages")).length;
const names = async (user, room) =>
  (await here(user, room)).map((person) => person.name);
const removedFrom = async (user, room) =>
  (
    await as(user, "select name from public.app_chat_removed_people($1)", [
      room,
    ])
  ).map((person) => person.name);
const clientRoom = `channel/${hall}`;

await db.query("delete from public.app_notifications");
await teamSay(OWNER, "Morning all");
check("before, a member gets Team chat", await teamReads(DEV), 1);
check("and an alert", (await news(DEV)).length, 1);
check(
  "a member cannot remove anyone",
  await chatPerson(DEV, "team", OTHER, false),
  "refused 42501",
);
check(
  "nor a client",
  await chatPerson(CLIENT, clientRoom, DEV, false),
  "refused 42501",
);
check(
  "a Super Admin cannot be kept out",
  await chatPerson(OWNER, "team", OWNER, false),
  "refused P0001",
);
await chatPerson(OWNER, "team", DEV, false);
await chatPerson(OWNER, "team", DEV, false);
check("removed: the old alert is gone", (await news(DEV)).length, 0);
await teamSay(OWNER, "Second");
check(
  "removed: cannot read, write, add a file, open one or get an alert",
  [
    await teamReads(DEV),
    await teamSay(DEV, "x"),
    await putFile(DEV, `team/${DEV}/b.png`),
    await sees(DEV, `team/${DEV}/a.png`),
    (await news(DEV)).length,
    await one(DEV, "select public.app_in_team_chat()"),
    await here(DEV, "team"),
  ],
  [0, "refused 42501", "refused 42501", 0, 0, false, []],
);
check(
  "removed: cannot react to a message",
  await one(DEV, "select public.app_chat_react('team', $1, '👍')", [
    await row("select id from public.app_team_messages limit 1"),
  ]),
  "refused P0001",
);
check(
  "they are off the people list",
  (await names(OWNER, "team")).includes("Dev"),
  false,
);
check("and on the removed list", await removedFrom(OWNER, "team"), ["Dev"]);
check(
  "only the Super Admin sees that list",
  await removedFrom(OTHER, "team"),
  [],
);
check(
  "nobody reads the table itself",
  await as(OTHER, "select * from public.app_chat_removed"),
  "refused 42501",
);
check("other chats still work", await read(DEV, hall), 3);
check("the others stay in", await teamReads(OTHER), 2);
await chatPerson(OWNER, "team", DEV, true);
check(
  "added back",
  [
    await teamReads(DEV),
    await teamSay(DEV, "Back"),
    await removedFrom(OWNER, "team"),
  ],
  [2, "Back", []],
);

await chatPerson(OWNER, clientRoom, DEV, false);
check(
  "out of a client chat, still in Team chat",
  [await read(DEV, hall), await say(DEV, hall, "x"), await teamReads(DEV)],
  [0, "refused 42501", 3],
);
check("the client no longer sees them", await names(CLIENT, clientRoom), [
  "Boss",
  "Carla Client",
]);
await chatPerson(OWNER, clientRoom, CLIENT, false);
const quiet = await work(CLIENT);
check(
  "a client without the chat still sees the project",
  [quiet.project, quiet.channel, quiet.unread, quiet.tasks.length],
  [shop, null, 0, 2],
);
check(
  "and cannot read or write it",
  [await read(CLIENT, hall), await say(CLIENT, hall, "x")],
  [0, "refused 42501"],
);
check("both are on the list", await removedFrom(OWNER, clientRoom), [
  "Carla Client",
  "Dev",
]);
await chatPerson(OWNER, clientRoom, CLIENT, true);
await chatPerson(OWNER, clientRoom, DEV, true);
check(
  "both added back",
  [
    await read(CLIENT, hall),
    await read(DEV, hall),
    (await work(CLIENT)).channel,
  ],
  [3, 3, hall],
);

const small = await one(
  OWNER,
  "select public.app_channel_save(null, 'Small', $1)",
  [[OWNER, DEV]],
);
await chatPerson(OWNER, `channel/${small}`, DEV, false);
check(
  "out of a channel",
  [await read(DEV, small), await names(OWNER, `channel/${small}`)],
  [0, ["Boss"]],
);
await chatPerson(OWNER, `channel/${small}`, DEV, true);
check("and back in", await names(DEV, `channel/${small}`), ["Boss", "Dev"]);
check(
  "a chat that is not there",
  await chatPerson(OWNER, `channel/${OWNER}`, DEV, false),
  "refused P0001",
);
check(
  "no function was missed",
  (
    await db.query(
      `select n.nspname || '.' || p.proname as name from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private')
         and p.prosrc ~ 'can_(see|change)\\(''chat''\\)' order by 1`,
    )
  ).rows.map((item) => item.name),
  [
    "private.in_channel",
    "private.in_team_chat",
    "private.writes_in_channel",
    "private.writes_in_team_chat",
  ],
);

console.log("\n6b. The page where a client sets a password");
const logo = `project/${shop}/${CLIENT}.webp`;
await db.query(
  "update public.app_work_projects set logo_path = $2 where id = $1",
  [shop, logo],
);
const card = (client, home = null) =>
  db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    const { rows } = await tx.query(
      "select * from public.app_client_invite_card($1, $2)",
      [client, home],
    );
    return rows;
  });
const shopCard = {
  full_name: "Carla Client",
  project_name: "Shop",
  logo_path: logo,
  logo_dark_path: null,
};
check("shows their name and project", await card(CLIENT, shop), [shopCard]);
check("works without the project in the link", await card(CLIENT), [shopCard]);
check("another project in the link shows their own", await card(CLIENT, bank), [
  shopCard,
]);
check("a team member id shows nothing", await card(DEV, shop), []);

console.log("\n7. Taking the client off");
await as(
  OWNER,
  "delete from public.app_work_project_clients where client_id = $1",
  [CLIENT],
);
check(
  "they see nothing any more",
  [
    (await work(CLIENT)).projects.length,
    await read(CLIENT, hall),
    await say(CLIENT, hall, "x"),
    await sees(CLIENT, file(hall, CLIENT)),
  ],
  [0, 0, "refused 42501", 0],
);
check("the team keeps the chat", await read(DEV, hall), 3);
check(
  "a member can still be deleted",
  await one(OWNER, "select public.app_force_delete_team_member($1)", [DEV]),
  [],
);

console.log("\n8. Forgot password");
const ask = (email, ip = "one") =>
  row("select public.app_password_reset_ask($1, $2)", [email, ip]);
const pending = (account) =>
  row(
    "select password_link_pending from public.app_client_users where id = $1",
    [account],
  );
await db.query(
  "update public.app_client_users set password_link_pending = false",
);
const asked = await ask(" Rival.Client@check.test ");
check(
  "a client gets a client link",
  [asked?.id, asked?.name, asked?.client],
  [RIVAL, "Rival Client", true],
);
check("and the link page opens for them", await pending(RIVAL), true);
check("not twice in one minute", await ask("rival.client@check.test"), null);
const team = await ask("other@check.test");
check(
  "the team still works",
  [team?.id, team?.client ?? false],
  [OTHER, false],
);
check("an unknown email gets nothing", await ask("nobody@check.test"), null);
await db.query(
  "update public.app_client_users set archived_at = now() where id = $1",
  [CLIENT],
);
check(
  "a client who was taken off gets nothing",
  await ask("carla.client@check.test"),
  null,
);
check(
  "nobody signed in can call it",
  await one(OTHER, "select public.app_password_reset_ask('a@b.co', 'x')"),
  "refused 42501",
);

console.log(`\n${pass} ok, ${fail} failed`);
await db.close();
process.exit(fail ? 1 : 0);
