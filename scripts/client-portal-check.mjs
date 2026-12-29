// The client's own pages: rooms, alerts, meetings, contracts and shared files. Runs on a throwaway database.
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
const [OWNER, MANAGER, DEV, CLIENT, PARTNER, RIVAL] = [1, 2, 3, 4, 5, 6].map(
  id,
);
const TEAM = { projects: "write", chat: "write" };
for (const [account, name, role, tabs] of [
  [OWNER, "Ghulam Boss", "owner"],
  [MANAGER, "Mona Manager", "member", TEAM],
  [DEV, "Dan Dev", "member", TEAM],
  [CLIENT, "Carla Client", "client"],
  [PARTNER, "Paul Partner", "client"],
  [RIVAL, "Rita Rival", "client"],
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
async function as(user, sql, values = [], role = "authenticated") {
  try {
    return await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user, role, session_id: user }),
      ]);
      await tx.exec(`set local role ${role}`);
      const { rows } = await tx.query(sql, values);
      return rows;
    });
  } catch (error) {
    return error.code === "P0001"
      ? `says ${error.message}`
      : `refused ${error.code}`;
  }
}
const one = async (...args) => {
  const rows = await as(...args);
  return typeof rows === "string" ? rows : Object.values(rows[0] ?? {})[0];
};
const server = (sql, values) => one(null, sql, values, "service_role");
const row = async (sql, values) =>
  Object.values((await db.query(sql, values)).rows[0] ?? {})[0];
const list = async (sql, values) => (await db.query(sql, values)).rows;

const project = (name) =>
  row("insert into public.app_work_projects (name) values ($1) returning id", [
    name,
  ]);
const shop = await project("Shop");
const bank = await project("Bank");
const person = {};
for (const [name, account] of [
  ["Mona", MANAGER],
  ["Dan", DEV],
])
  person[name] = await row(
    "insert into public.app_work_people (name, profile_id) values ($1, $2) returning id",
    [name, account],
  );
await db.query(
  "insert into public.app_work_tasks (title, project_id, person_id, manager_id, status, task_date) values ('Build the cart', $1, $2, $3, 'in_progress', '2026-12-22')",
  [shop, person.Dan, person.Mona],
);

const invite = (client, home) =>
  one(
    OWNER,
    "insert into public.app_work_project_clients (project_id, client_id) values ($1, $2) returning client_id",
    [home, client],
  );
await invite(CLIENT, shop);
await invite(RIVAL, bank);
await db.query("delete from public.app_notifications");

const alerts = (user) =>
  list(
    "select kind, title, body, href from public.app_notifications where profile_id = $1 order by created_at, title",
    [user],
  );
const clearAlerts = () => db.query("delete from public.app_notifications");
const work = (user, target = null) =>
  one(user, "select public.app_client_work($1)", [target]);

console.log("\n1. Chat rooms with a client");
const saveRoom = (user, target, name, people, home = null) =>
  one(user, "select public.app_channel_save($1, $2, $3, $4)", [
    target,
    name,
    people,
    home,
  ]);
const main = await row(
  "select id from public.app_channels where project_id = $1",
  [shop],
);
check(
  "a member cannot open a room",
  await saveRoom(DEV, null, "Sneaky", [DEV], shop),
  "refused 42501",
);
check(
  "a client cannot open one either",
  await saveRoom(CLIENT, null, "Sneaky", [DEV], shop),
  "refused 42501",
);
const empty = await project("Nobody yet");
check(
  "a project with no client gets no room",
  await saveRoom(OWNER, null, "Early", [OWNER], empty),
  "says Invite the client to the project first.",
);
const room = await saveRoom(OWNER, null, "With Ghulam", [OWNER], shop);
check("the Super Admin opens one", /^[0-9a-f-]{36}$/.test(room), true);
check(
  "the client is told about it",
  (await alerts(CLIENT)).map((item) => [item.kind, item.title, item.href]),
  [["channel_people", "With Ghulam", `/portal/project/${shop}/chat/${room}`]],
);
check(
  "the same name twice on one project",
  await saveRoom(OWNER, null, "with ghulam", [OWNER], shop),
  "says There is already a channel with that name.",
);
check(
  "a team channel may have that name",
  /^[0-9a-f-]{36}$/.test(await saveRoom(OWNER, null, "With Ghulam", [DEV])),
  true,
);
check(
  "the client has both rooms, the main one first",
  (await work(CLIENT)).rooms.map((item) => item.name),
  ["", "With Ghulam"],
);
const rooms = (user) =>
  as(
    user,
    "select id from public.app_channels where project_id = $1 order by name",
    [shop],
  ).then((rows) => rows.map((item) => item.id));
check("the manager is only in the main room", await rooms(MANAGER), [main]);
check("another client is in neither", await rooms(RIVAL), []);
check("the Super Admin sees both", await rooms(OWNER), [main, room]);

const say = (user, hall, body) =>
  one(
    user,
    "insert into public.app_channel_messages (channel_id, body) values ($1, $2) returning body",
    [hall, body],
  );
await clearAlerts();
check("the client writes in the room", await say(CLIENT, room, "Hi"), "Hi");
check(
  "only the people in it are told",
  [
    (await alerts(OWNER)).map((item) => item.title),
    await alerts(MANAGER),
    await alerts(DEV),
    await alerts(CLIENT),
  ],
  [["Shop client chat, With Ghulam"], [], [], []],
);
check(
  "the manager cannot write in it",
  await say(MANAGER, room, "Hello?"),
  "refused 42501",
);
await clearAlerts();
await say(OWNER, room, "Hello Carla");
check(
  "the client is told about an answer",
  (await alerts(CLIENT)).map((item) => [item.title, item.body, item.href]),
  [
    [
      "With Ghulam",
      "Ghulam Boss: Hello Carla",
      `/portal/project/${shop}/chat/${room}`,
    ],
  ],
);
check(
  "and it counts as not read",
  (await work(CLIENT)).rooms.map((item) => item.unread),
  [0, 1],
);
check(
  "opening it clears the alert",
  [
    await one(CLIENT, "select public.app_chat_read($1)", [`channel/${room}`]),
    (await work(CLIENT)).unread,
  ],
  [1, 0],
);
await saveRoom(OWNER, room, "Money talk", [OWNER, MANAGER]);
check("a new name and one more person", await rooms(MANAGER), [main, room]);
check(
  "the room stays with its project",
  await row("select project_id from public.app_channels where id = $1", [room]),
  shop,
);
const setPerson = (hall, who, allowed) =>
  one(OWNER, "select public.app_chat_person($1, $2, $3)", [
    `channel/${hall}`,
    who,
    allowed,
  ]);
await setPerson(room, MANAGER, false);
check("taken off the room, still in the main one", await rooms(MANAGER), [
  main,
]);
await setPerson(room, CLIENT, false);
check("a client can be taken out of one room", await rooms(CLIENT), [main]);
await setPerson(room, CLIENT, true);
check("and added back", await rooms(CLIENT), [main, room]);
check(
  "the main client chat cannot be deleted",
  await as(
    OWNER,
    "delete from public.app_channels where id = $1 returning id",
    [main],
  ),
  [],
);
check(
  "a room can",
  (
    await as(
      OWNER,
      "delete from public.app_channels where id = $1 returning id",
      [room],
    )
  ).length,
  1,
);

console.log("\n2. Phone notifications for a client");
const savePush = (user, name) =>
  one(user, "select public.app_push_save($1, 'key', 'auth')", [
    `https://push.check.test/${name}`,
  ]);
for (const account of [CLIENT, OWNER])
  await db.query(
    "insert into auth.sessions (id, user_id) values ($1, $1) on conflict do nothing",
    [account],
  );
check("a client saves their phone", await savePush(CLIENT, "carla"), "");
const devices = (user) =>
  server("select public.app_push_devices_of($1)", [user]).then(
    (found) => found.length,
  );
check("it gets their notifications", await devices(CLIENT), 1);
await db.query(
  "update public.app_client_users set archived_at = now() where id = $1",
  [CLIENT],
);
check("not once they are archived", await devices(CLIENT), 0);
check(
  "and an archived client cannot save one",
  await savePush(CLIENT, "again"),
  "refused 42501",
);
await db.query(
  "update public.app_client_users set archived_at = null where id = $1",
  [CLIENT],
);

console.log("\n3. The client's time zone");
const zone = () =>
  row("select timezone from public.app_client_users where id = $1", [CLIENT]);
await one(CLIENT, "select public.app_client_zone('Mars/Base')");
check("a made up zone is not kept", await zone(), "");
await one(CLIENT, "select public.app_client_zone('America/New_York')");
check("a real one is", await zone(), "America/New_York");

console.log("\n4. Meetings");
await clearAlerts();
const hours = (count) => new Date(Date.now() + count * 3_600_000).toISOString();
const meet = (user, target, change = {}) =>
  one(user, "select public.app_client_meeting_save($1, $2)", [
    target,
    JSON.stringify({
      project: shop,
      host: OWNER,
      startsAt: hours(72),
      endsAt: hours(73),
      title: "Kick off",
      ...change,
    }),
  ]);
check("a developer cannot book one", await meet(DEV, null), "refused 42501");
check("a client cannot either", await meet(CLIENT, null), "refused 42501");
check(
  "not in the past",
  await meet(OWNER, null, { startsAt: hours(-2), endsAt: hours(-1) }),
  "says That time has passed.",
);
check(
  "not on a project without a client",
  await meet(OWNER, null, { project: empty }),
  "says Invite the client to the project first.",
);
check(
  "not with a client as the host",
  await meet(OWNER, null, { host: CLIENT }),
  "says Pick who the meeting is with.",
);
check(
  "only a safe link",
  await meet(OWNER, null, { link: "javascript:alert(1)" }),
  "refused 23514",
);
const meeting = await meet(MANAGER, null);
check("the manager books it", /^[0-9a-f-]{36}$/.test(meeting), true);
check(
  "the client and the host are told",
  [
    (await alerts(CLIENT)).map((item) => [item.title, item.href]),
    (await alerts(OWNER)).map((item) => item.title),
    await alerts(RIVAL),
  ],
  [
    [["Meeting with Ghulam Boss", `/portal/project/${shop}`]],
    ["Shop: client meeting"],
    [],
  ],
);
check(
  "the client reads the time in their own zone",
  (await alerts(CLIENT))[0].body,
  await row(
    "select to_char(starts_at at time zone 'America/New_York', 'FMDay FMDD FMMonth, FMHH12:MI AM') from public.app_client_meetings where id = $1",
    [meeting],
  ),
);
const next = async (user, home = null) =>
  (await one(user, "select public.app_client_meetings_next($1)", [home])).map(
    (item) => item.id,
  );
check(
  "who sees it",
  [
    await next(CLIENT),
    await next(OWNER),
    await next(MANAGER),
    await next(DEV),
    await next(RIVAL),
  ],
  [[meeting], [meeting], [meeting], [], []],
);

const due = () => server("select public.app_client_meeting_due()");
// Puts the meeting at a time in the client's day, as if it was booked long ago.
const place = (start, booked = "now() - interval '9 days'") =>
  db.exec(
    `update public.app_client_meetings set starts_at = ${start}, ends_at = ${start} + interval '1 hour', timed_at = ${booked} where id = '${meeting}'`,
  );
const kinds = (found) => found.map((item) => item.kind);
check("three days ahead nothing goes out", await due(), []);
await clearAlerts();
await place("now() + interval '23 hours 50 minutes'");
const already = await row(
  "select now() >= least((((now() + interval '23 hours 50 minutes') at time zone 'America/New_York')::date + time '08:00') at time zone 'America/New_York', now() + interval '22 hours 50 minutes')",
);
check("one day before, the reminder goes out", kinds(await due()), [
  already ? "morning" : "day",
]);
check(
  "with an alert too",
  (await alerts(CLIENT)).map((item) => item.kind),
  ["client_meeting"],
);
check("and only once", await due(), []);

// A zone where it is now just past 8, and one where it is not 8 yet.
const zoneWhere = (test) =>
  row(
    `select name from pg_timezone_names where name like 'Etc/GMT%' and ${test} order by name limit 1`,
  );
const after8 = await zoneWhere(
  "extract(hour from now() at time zone name) between 8 and 18",
);
const before8 = await zoneWhere(
  "extract(hour from now() at time zone name) between 1 and 6",
);
const setZone = (name) =>
  db.query("update public.app_client_users set timezone = $2 where id = $1", [
    CLIENT,
    name,
  ]);
await setZone(after8);
await place("now() + interval '3 hours'");
check("past 8 in their morning, on the day", kinds(await due()), ["morning"]);
check("only once as well", await due(), []);
await setZone(before8);
await place("now() + interval '12 hours'");
check("before 8 in their morning only the day one is due", kinds(await due()), [
  "day",
]);
await place("now() + interval '11 hours'", "now()");
check("booked today at short notice: no day reminder", await due(), []);
await setZone(before8);
await place("now() + interval '50 minutes'");
check("a very early meeting is reminded one hour ahead", kinds(await due()), [
  "morning",
]);
await place("now() + interval '4 days'");
await clearAlerts();
await meet(OWNER, meeting, { startsAt: hours(96), endsAt: hours(97) });
check(
  "a new time is told",
  (await alerts(CLIENT)).map((item) => item.title),
  ["Your meeting with Ghulam Boss has a new time"],
);
check(
  "a client cannot cancel",
  await one(CLIENT, "select public.app_client_meeting_cancel($1)", [meeting]),
  "refused 42501",
);
await clearAlerts();
await one(OWNER, "select public.app_client_meeting_cancel($1)", [meeting]);
check(
  "cancelled: told, and gone",
  [
    (await alerts(CLIENT)).map((item) => item.title),
    await next(CLIENT),
    await next(OWNER),
  ],
  [["Your meeting with Ghulam Boss is cancelled"], [], []],
);
check(
  "the reminder list is only for the server",
  await one(CLIENT, "select public.app_client_meeting_due()"),
  "refused 42501",
);
const side = async (user) =>
  (await one(user, "select public.app_project_side($1)", [shop])) ?? null;
const [asOwner, asDev] = [await side(OWNER), await side(DEV)];
check(
  "the project page knows who runs it and who the client is",
  [asOwner.runs, asOwner.clients.length, asDev?.runs ?? false],
  [true, 1, false],
);
check("a client cannot ask that", await side(CLIENT), null);

console.log("\n5. Writing a contract");
const doc = (...lines) => ({
  type: "doc",
  content: lines.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});
const add = (user, title = "Main contract") =>
  one(user, "select public.app_contract_add($1, $2)", [shop, title]);
check("a developer cannot write one", await add(DEV), "refused 42501");
check("a client cannot", await add(CLIENT), "refused 42501");
const contract = await add(MANAGER);
const read = (user) => one(user, "select public.app_contract($1)", [contract]);
const newest = async (user = OWNER) => (await read(user)).revisions.at(-1);
const write = async (user, content, extra = {}) => {
  const draft = await newest();
  return one(user, "select public.app_contract_write($1, $2, $3, $4, $5)", [
    draft.id,
    JSON.stringify(content),
    extra.from ?? draft.came_from,
    extra.why ?? draft.reason,
    extra.seen ?? draft.saved_at,
  ]);
};
const send = async (user = OWNER) =>
  one(user, "select public.app_contract_send($1)", [(await newest()).id]);
const label = (item) =>
  `V${item.version}${item.round ? ` R${item.round}` : ""}`;
await clearAlerts();
check("the first one is V1", label(await newest()), "V1");
check("an empty one is not sent", await send(), "says The contract is empty.");
check(
  "a draft can be saved",
  (await write(MANAGER, doc("We build a shop.", "It costs 100."))) !== null,
  true,
);
check(
  "an old copy does not write over a newer one",
  await write(OWNER, doc("Old words"), { seen: "2026-01-01T00:00:00Z" }),
  null,
);
check(
  "the client does not see a draft",
  [
    await read(CLIENT),
    await one(CLIENT, "select public.app_contracts_of($1)", [shop]),
    await one(CLIENT, "select public.app_contract_text($1)", [
      (await newest()).id,
    ]),
  ],
  [undefined, [], undefined].map((value) => value ?? null),
);
check("and a developer does not either", (await read(DEV)) ?? null, null);
check(
  "the tables cannot be read directly",
  await as(CLIENT, "select * from public.app_contract_revisions"),
  "refused 42501",
);

console.log("\n6. Rounds with the client");
check("sent", await send(MANAGER), "");
check(
  "the client is told",
  (await alerts(CLIENT)).map((item) => [item.title, item.body, item.href]),
  [
    [
      "Mona Manager sent you a contract",
      "Main contract, V1. Please read it and answer.",
      `/portal/project/${shop}/contract/${contract}`,
    ],
  ],
);
check("now the client sees it", label((await read(CLIENT)).revisions[0]), "V1");
check("another client does not", (await read(RIVAL)) ?? null, null);
const opened = async () =>
  one(CLIENT, "select public.app_contract_opened($1)", [(await newest()).id]);
await opened();
await opened();
check(
  "opening it is written down once",
  (await read(OWNER)).events.map((item) => item.kind),
  ["opened", "sent"],
);
check(
  "what was sent cannot be written again",
  await write(OWNER, doc("Changed later")),
  "says This was already sent, so it cannot be changed.",
);
check(
  "not even by the database owner",
  await db
    .query("update public.app_contract_revisions set doc = '{}'")
    .catch((error) => error.message),
  "A contract the client has seen cannot be changed.",
);
const answer = async (user, approved, note = "", device = null) =>
  one(user, "select public.app_contract_answer($1, $2, $3, $4)", [
    (await newest()).id,
    approved,
    note,
    device ? JSON.stringify(device) : null,
  ]);
check(
  "the team cannot approve for the client",
  await answer(OWNER, true),
  "says That contract was not found.",
);
check(
  "another client cannot",
  await answer(RIVAL, true),
  "says That contract was not found.",
);
check(
  "changes need words",
  await answer(CLIENT, false, "  "),
  "says Write what should change.",
);
await clearAlerts();
check(
  "the client asks for changes",
  await answer(CLIENT, false, "Make it 90"),
  "",
);
check(
  "whoever runs the project is told",
  [
    (await alerts(OWNER)).map((item) => [item.title, item.body, item.href]),
    (await alerts(MANAGER)).length,
    await alerts(DEV),
  ],
  [
    [
      [
        "Carla Client wants changes in V1 of Main contract",
        "Make it 90",
        `/tasks/projects/${shop}/contracts/${contract}`,
      ],
    ],
    1,
    [],
  ],
);
const revise = (user = OWNER) =>
  one(user, "select public.app_contract_revise($1)", [contract]);
check(
  "a client cannot start a round",
  (await revise(CLIENT)).slice(0, 4),
  "says",
);
const draft = await revise();
check("the same draft is given back", await revise(MANAGER), draft);
const r1 = await newest();
check(
  "it is V1 R1, asked for by the client, with their words",
  [label(r1), r1.came_from, r1.reason],
  ["V1 R1", "client", "Make it 90"],
);
check(
  "sending it unchanged is refused",
  await send(),
  "says Nothing has changed since V1.",
);
await write(OWNER, doc("We build a shop.", "It costs 90."));
await clearAlerts();
await send();
check(
  "the client hears about a revision",
  (await alerts(CLIENT)).map((item) => [item.title, item.body]),
  [
    [
      "Ghulam Boss sent a revision",
      "Main contract, V1 R1. Please read it and answer.",
    ],
  ],
);
const text = await one(CLIENT, "select public.app_contract_text($1)", [r1.id]);
check(
  "they get the text and the one before it",
  [
    text.doc.content[1].content[0].text,
    text.before.doc.content[1].content[0].text,
  ],
  ["It costs 90.", "It costs 100."],
);
check(
  "the text says what it is, with no approval yet",
  [text.title, text.version, text.round, text.approval],
  ["Main contract", 1, 1, null],
);
check(
  "another client gets no text",
  (await one(RIVAL, "select public.app_contract_text($1)", [r1.id])) ?? null,
  null,
);
await revise();
await write(OWNER, doc("We build a shop.", "It costs 95."), { from: "team" });
await send();
check(
  "a newer round replaces one with no answer",
  (await read(CLIENT)).revisions.map((item) => [label(item), item.status]),
  [
    ["V1", "changes"],
    ["V1 R1", "replaced"],
    ["V1 R2", "sent"],
  ],
);
check(
  "the replaced one cannot be approved",
  await one(CLIENT, "select public.app_contract_answer($1, true, '', null)", [
    r1.id,
  ]),
  "says There is a newer one or it was already answered. Open it again.",
);
const device = { address: "203.0.113.7", browser: "Firefox on Linux" };
check("approved", await answer(CLIENT, true, "", device), "");
const approved = await newest();
check(
  "kept: who, from where, and the text's fingerprint",
  [
    approved.status,
    approved.answered_by_name,
    approved.answered_by_email,
    approved.answer_device,
    approved.doc_hash.length,
    approved.answered_at !== null,
  ],
  ["approved", "Carla Client", "carla.client@check.test", device, 64, true],
);
check(
  "the client does not see the device record",
  (await newest(CLIENT)).answer_device,
  null,
);
check(
  "an approval cannot be changed later",
  await db
    .query(
      "update public.app_contract_revisions set answered_at = now() + interval '1 day' where status = 'approved'",
    )
    .catch((error) => error.message),
  "A contract the client has seen cannot be changed.",
);
check(
  "a second answer is refused",
  (await answer(CLIENT, false, "Wait")).slice(0, 20),
  "says There is a newe",
);

console.log("\n7. Signed copy and evidence");
const store = async (user, name, home = shop, as_ = user) => {
  const path = `${home}/${as_}/${name}`;
  const stored = await as(
    user,
    "insert into storage.objects (bucket_id, name) values ('app-contract-files', $1)",
    [path],
  );
  return typeof stored === "string" ? stored : path;
};
const signIt = (user, revision, signed, evidence = null) =>
  one(user, "select public.app_contract_sign($1, $2, $3)", [
    revision,
    signed,
    evidence,
  ]);
const filesOf = (user, revision) =>
  one(user, "select public.app_contract_files($1)", [revision]);
const signedFile = await store(OWNER, "signed.pdf");
check(
  "only who runs the project uploads",
  [
    signedFile,
    (await store(CLIENT, "x.pdf")).slice(0, 7),
    (await store(DEV, "x.pdf")).slice(0, 7),
    (await store(OWNER, "x.pdf", shop, MANAGER)).slice(0, 7),
  ],
  [`${shop}/${OWNER}/signed.pdf`, "refused", "refused", "refused"],
);
check(
  "a client and a developer cannot mark it signed",
  [
    await signIt(CLIENT, approved.id, signedFile),
    await signIt(DEV, approved.id, signedFile),
  ],
  ["says That contract was not found.", "says That contract was not found."],
);
check(
  "the signed copy comes first, and it has to be uploaded",
  [
    await signIt(OWNER, approved.id, null, signedFile),
    await signIt(OWNER, approved.id, `${shop}/${OWNER}/missing.pdf`),
    await signIt(MANAGER, approved.id, signedFile),
  ],
  [
    "says Add the signed contract first.",
    "says The file did not upload. Try again.",
    "says The file did not upload. Try again.",
  ],
);
check(
  "one with changes asked is not signed",
  await signIt(OWNER, r1.id, signedFile),
  "says Only a contract the client has, or approved, can be signed.",
);
await clearAlerts();
check("signed", await signIt(OWNER, approved.id, signedFile), []);
check(
  "the client and the other manager are told, not who uploaded",
  [
    (await alerts(CLIENT)).map((item) => item.title),
    (await alerts(MANAGER)).map((item) => item.title),
    (await alerts(OWNER)).length,
  ],
  [["Main contract is signed"], ["Main contract, V1 R2 is signed"], 0],
);
check(
  "the approval stays as it was",
  [
    (await newest()).answered_by_name,
    (await newest()).sign_state,
    (await newest()).has_signed_file,
    (await newest()).has_evidence,
  ],
  ["Carla Client", "signed", true, false],
);
await clearAlerts();
const evidence = await store(OWNER, "certificate.pdf");
check(
  "evidence later, with no second alert",
  [
    await signIt(OWNER, approved.id, null, evidence),
    (await alerts(CLIENT)).length,
    (await newest(CLIENT)).has_evidence,
  ],
  [[], 0, true],
);
const better = await store(OWNER, "signed-2.pdf");
check(
  "a wrong file is changed, and the old one is given back to delete",
  [await signIt(OWNER, approved.id, better), await filesOf(OWNER, approved.id)],
  [[signedFile], { signed: better, evidence }],
);
check(
  "the history has each step",
  (await read(OWNER)).events.slice(0, 3).map((item) => item.kind),
  ["files", "files", "signed"],
);
check(
  "who may open the files",
  [
    (await filesOf(CLIENT, approved.id))?.signed,
    (await filesOf(MANAGER, approved.id))?.signed,
    await filesOf(DEV, approved.id),
    await filesOf(RIVAL, approved.id),
  ],
  [better, better, null, null],
);

const v2 = await revise();
check("after an approval the next one is V2", label(await newest()), "V2");
check(
  "a draft is not signed",
  await signIt(OWNER, v2, better),
  "says Only a contract the client has, or approved, can be signed.",
);
await write(OWNER, doc("We build a shop.", "It costs 95.", "And an app."));
await send();
check(
  "signed outside without an answer here",
  await signIt(OWNER, v2, await store(OWNER, "v2.pdf")),
  [],
);
const outside = await newest();
check(
  "it is approved, with no made up approval",
  [
    outside.status,
    outside.answered_by_name,
    (await one(CLIENT, "select public.app_contract_text($1)", [v2])).approval,
  ],
  ["approved", null, null],
);

await clearAlerts();
const addSigned = (user, title, signed, proof = null) =>
  one(user, "select public.app_contract_add_signed($1, $2, $3, $4)", [
    shop,
    title,
    signed,
    proof,
  ]);
check(
  "a signed contract needs a name, a file and the right person",
  [
    await addSigned(OWNER, " ", better),
    await addSigned(OWNER, "NDA", null),
    await addSigned(CLIENT, "NDA", better),
    await addSigned(DEV, "NDA", better),
  ],
  [
    "says Give the contract a name.",
    "says Add the signed contract first.",
    "refused 42501",
    "refused 42501",
  ],
);
const nda = await addSigned(
  OWNER,
  "NDA",
  await store(OWNER, "nda.pdf"),
  await store(OWNER, "nda-proof.pdf"),
);
const ndaSeen = await one(CLIENT, "select public.app_contract($1)", [nda]);
check(
  "the client sees one that was only uploaded",
  [
    ndaSeen.title,
    ndaSeen.revisions.map((item) => [
      item.status,
      item.sign_state,
      item.sent_at,
      item.has_signed_file,
      item.has_evidence,
    ]),
    (await alerts(CLIENT)).map((item) => item.title),
  ],
  ["NDA", [["approved", "signed", null, true, true]], ["NDA is signed"]],
);
await revise();
await write(OWNER, doc("Something else"));
check("V2 is approved too, so the next one is V3", label(await newest()), "V3");
await one(OWNER, "select public.app_contract_discard($1)", [
  (await newest()).id,
]);
check("a draft can be thrown away", label(await newest()), "V2");
check(
  "a sent one cannot",
  await one(OWNER, "select public.app_contract_discard($1)", [v2]),
  "says That draft was not found.",
);
const spare = await add(OWNER, "Spare");
await one(
  OWNER,
  "select public.app_contract_discard((public.app_contract($1) -> 'revisions' -> 0 ->> 'id')::uuid)",
  [spare],
);
check(
  "a contract with only a draft goes with it",
  await row("select count(*)::int from public.app_contracts where id = $1", [
    spare,
  ]),
  0,
);
check(
  "a project with a contract the client has seen cannot be deleted",
  await as(OWNER, "delete from public.app_work_projects where id = $1", [shop]),
  "says A contract the client has seen cannot be deleted.",
);

console.log("\n8. Shared files");
const upload = async (user, home, name, as_ = user) => {
  const path = `${home}/${as_}/${name}`;
  const stored = await as(
    user,
    "insert into storage.objects (bucket_id, name) values ('app-client-files', $1)",
    [path],
  );
  if (typeof stored === "string") return stored;
  return one(
    user,
    "insert into public.app_client_files (project_id, title, path, name) values ($1, $2, $3, $2) returning title",
    [home, name, path],
  );
};
await clearAlerts();
check(
  "the client adds a file",
  await upload(CLIENT, shop, "logo.png"),
  "logo.png",
);
check(
  "whoever runs the project is told",
  (await alerts(OWNER)).map((item) => [item.title, item.body]),
  [["Carla Client added a file", "Shop, logo.png"]],
);
check(
  "a developer on the project adds one",
  await upload(DEV, shop, "plan.pdf"),
  "plan.pdf",
);
check(
  "the client is told",
  (await alerts(CLIENT)).map((item) => [item.title, item.href]),
  [["Dan Dev shared a file", `/portal/project/${shop}/resources`]],
);
const files = async (user) =>
  (
    await as(user, "select title from public.app_client_files order by title")
  ).map((item) => item.title);
check(
  "both sides see both, another client none",
  [await files(CLIENT), await files(DEV), await files(RIVAL)],
  [["logo.png", "plan.pdf"], ["logo.png", "plan.pdf"], []],
);
check(
  "another client cannot upload here",
  await upload(RIVAL, shop, "virus.exe"),
  "refused 42501",
);
check(
  "nobody uploads as someone else",
  await upload(CLIENT, shop, "fake.pdf", DEV),
  "refused 42501",
);
check(
  "a row without its file is refused",
  await one(
    CLIENT,
    "insert into public.app_client_files (project_id, title, path, name) values ($1, 'x', $2, 'x')",
    [shop, `${shop}/${CLIENT}/missing.png`],
  ),
  "says A file did not upload.",
);
const drop = async (user, title) =>
  (
    await as(
      user,
      "delete from public.app_client_files where title = $1 returning id",
      [title],
    )
  ).length;
check(
  "a client deletes no file, not even their own",
  [await drop(CLIENT, "plan.pdf"), await drop(CLIENT, "logo.png")],
  [0, 0],
);
const retag = (user, title, tags) =>
  one(
    user,
    "update public.app_client_files set tags = $2 where title = $1 returning tags",
    [title, tags],
  );
check(
  "the team tags a file, twice the same is one",
  await retag(MANAGER, "logo.png", [" Brand ", "brand", "Invoices"]),
  ["Brand", "Invoices"],
);
check(
  "a client cannot change tags",
  (await retag(CLIENT, "logo.png", ["x"])) ?? null,
  null,
);
check(
  "the manager deletes any",
  [await drop(MANAGER, "plan.pdf"), await drop(MANAGER, "logo.png")],
  [1, 1],
);
check(
  "a file from the client opens the shared files of the team",
  await row(
    "select href from public.app_notifications where profile_id = $1 and kind = 'client_file' order by created_at desc limit 1",
    [OWNER],
  ),
  `/tasks/projects/${shop}?open=files`,
);

console.log("\n8b. Payments");
await clearAlerts();
const pay = (user, home = shop) =>
  one(
    user,
    "insert into public.app_client_payments (project_id, title, amount, currency, due_on) values ($1, 'Second half', 500000, 'USD', '2027-01-05') returning id",
    [home],
  );
check(
  "only the Super Admin adds one",
  [await pay(MANAGER), await pay(CLIENT)],
  ["refused 42501", "refused 42501"],
);
const payment = await pay(OWNER);
check(
  "the client is told, with commas in the amount",
  (await alerts(CLIENT)).map((item) => [item.kind, item.title, item.body]),
  [
    [
      "client_payment",
      "Payment reminder: Second half",
      "$5,00,000, due 5 Jan 2027",
    ],
  ],
);
const payments = async (user) =>
  (await as(user, "select id from public.app_client_payments")).length;
check(
  "the client and the Super Admin see it, nobody else",
  [
    await payments(CLIENT),
    await payments(OWNER),
    await payments(MANAGER),
    await payments(RIVAL),
  ],
  [1, 1, 0, 0],
);
check(
  "a client cannot mark it paid or delete it",
  [
    await as(
      CLIENT,
      "update public.app_client_payments set paid_at = now() where id = $1 returning id",
      [payment],
    ),
    await as(
      CLIENT,
      "delete from public.app_client_payments where id = $1 returning id",
      [payment],
    ),
  ],
  [[], []],
);
const remind = (user) =>
  one(user, "select public.app_client_payment_remind($1)", [payment]);
check(
  "not twice in a row",
  await remind(OWNER),
  "says You just sent this one. Wait a few minutes.",
);
await db.query(
  "update public.app_client_payments set reminded_at = now() - interval '1 day' where id = $1",
  [payment],
);
check("a manager cannot remind", await remind(MANAGER), "refused 42501");
await remind(OWNER);
check("a reminder tells the client again", (await alerts(CLIENT)).length, 2);
await as(
  OWNER,
  "update public.app_client_payments set paid_at = now() where id = $1",
  [payment],
);
await db.query(
  "update public.app_client_payments set reminded_at = now() - interval '1 day' where id = $1",
  [payment],
);
check(
  "a paid one gets no reminder",
  await remind(OWNER),
  "says That payment was not found, or it is paid.",
);

console.log("\n8c. The client's own profile");
const rename = (user, name, photo = null) =>
  one(user, "select public.app_client_profile_save($1, $2)", [name, photo]);
await rename(CLIENT, "Carla C");
check(
  "a new name",
  await row("select full_name from public.app_client_users where id = $1", [
    CLIENT,
  ]),
  "Carla C",
);
check(
  "not someone else's photo",
  await rename(CLIENT, "Carla C", `${DEV}/a.png`),
  "refused 42501",
);
check(
  "not without a name",
  String(await rename(CLIENT, "  ")).slice(0, 4),
  "says",
);

console.log("\n9. A client who is taken off the project");
await db.query(
  "delete from public.app_work_project_clients where client_id = $1",
  [CLIENT],
);
check(
  "sees nothing of it any more",
  [
    (await work(CLIENT)).projects,
    (await read(CLIENT)) ?? null,
    await files(CLIENT),
    await rooms(CLIENT),
  ],
  [[], null, [], []],
);

console.log(`\n${pass} ok, ${fail} failed`);
await db.close();
process.exit(fail ? 1 : 0);
