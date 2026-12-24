// Who sees which task, project, file and key. Runs on a throwaway database.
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

// The local database has no vault, so a plain copy stands in for it.
await db.exec(`
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text);
  create view vault.decrypted_secrets as select id, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(a text, b text, c text) returns uuid language sql as
    $$ insert into vault.secrets (secret) values (a) returning id $$;
  create function vault.update_secret(i uuid, a text, b text, c text) returns void language sql as
    $$ update vault.secrets set secret = a where id = i $$;
`);

const id = (n) => `d0f00000-0000-4000-8000-00000000000${n}`;
const [GHULAM, HARIS, HAMZA, WAHEED, HAMNA] = [1, 2, 3, 4, 5].map(id);
for (const [account, name, role] of [
  [GHULAM, "Boss", "owner"],
  [HARIS, "One", "member"],
  [HAMZA, "Two", "member"],
  [WAHEED, "Three", "member"],
  [HAMNA, "Four", "member"],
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
  `update public.app_profiles set tab_access = '{"projects": "read"}' where id = $1`,
  [WAHEED],
);

const people = {};
for (const [name, account] of Object.entries({
  Ghulam: GHULAM,
  Haris: HARIS,
  Hamza: HAMZA,
  Waheed: WAHEED,
  Hamna: HAMNA,
})) {
  const { rows } = await db.query(
    "update public.app_work_people set profile_id = $1 where name = $2 returning id",
    [account, name],
  );
  people[name] = rows[0].id;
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
const column = async (user, sql, values) => {
  const rows = await as(user, sql, values);
  return typeof rows === "string"
    ? rows
    : rows.map((row) => Object.values(row)[0]);
};

const addProject = (user, name) =>
  one(
    user,
    "insert into public.app_work_projects (name) values ($1) returning id",
    [name],
  );
const addTask = (user, title, project, person, manager = null) =>
  one(
    user,
    "insert into public.app_work_tasks (title, project_id, person_id, manager_id) values ($1, $2, $3, $4) returning id",
    [title, project, person, manager],
  );
const titles = (user) =>
  column(user, "select title from public.app_work_tasks order by number");
const projects = (user) =>
  column(user, "select name from public.app_work_projects order by name");

const drive = await addProject(GHULAM, "Drive247");
const secret = await addProject(GHULAM, "Secret");
const harisTask = await addTask(GHULAM, "Haris one", drive, people.Haris);
const hamzaTask = await addTask(
  GHULAM,
  "Hamza one",
  drive,
  people.Hamza,
  people.Waheed,
);
await addTask(GHULAM, "Hidden", secret, people.Ghulam);
const loose = await addTask(GHULAM, "No project", null, people.Hamza);

console.log("\n1. Lists");
check("owner sees every task", await titles(GHULAM), [
  "Haris one",
  "Hamza one",
  "Hidden",
  "No project",
]);
check("Haris sees his own task only", await titles(HARIS), ["Haris one"]);
check("Haris sees Drive247 only", await projects(HARIS), ["Drive247"]);
check("Hamza sees his", await titles(HAMZA), ["Hamza one", "No project"]);
check("a manager sees the task", await titles(WAHEED), ["Hamza one"]);
check("someone with no task sees none", await titles(HAMNA), []);
check("and no project", await projects(HAMNA), []);
check(
  "count of Drive247 for Haris",
  await one(
    HARIS,
    "select count(*)::int from public.app_work_tasks where project_id = $1",
    [drive],
  ),
  1,
);
check(
  "names with faces are still there for picking",
  (await as(HARIS, "select * from public.app_work_people_list()")).length,
  7,
);

console.log("\n2. Going straight to someone else's task");
check(
  "read",
  await column(HARIS, "select id from public.app_work_tasks where id = $1", [
    hamzaTask,
  ]),
  [],
);
check(
  "change",
  await column(
    HARIS,
    "update public.app_work_tasks set title = 'x' where id = $1 returning id",
    [hamzaTask],
  ),
  [],
);
check(
  "change without reading it",
  await as(
    HARIS,
    "update public.app_work_tasks set title = 'x' where id = $1",
    [hamzaTask],
  ).then(() =>
    db
      .query("select title from public.app_work_tasks where id = $1", [
        hamzaTask,
      ])
      .then(({ rows }) => rows[0].title),
  ),
  "Hamza one",
);
check(
  "add myself to it",
  await as(
    HARIS,
    "insert into public.app_work_task_people (task_id, person_id) values ($1, $2)",
    [hamzaTask, people.Haris],
  ),
  "refused 42501",
);
check(
  "make a task in a project I can't see",
  await addTask(HARIS, "In", secret, people.Haris),
  "refused 42501",
);
check(
  "move my task into it",
  await as(
    HARIS,
    "update public.app_work_tasks set project_id = $1 where id = $2",
    [secret, harisTask],
  ),
  "refused 42501",
);
check(
  "make a task in someone else's name",
  await as(
    HARIS,
    "insert into public.app_work_tasks (title, created_by) values ('x', $1)",
    [HAMZA],
  ),
  "refused 42501",
);
check(
  "say I made my task",
  await one(
    HARIS,
    "update public.app_work_tasks set created_by = $1 where id = $2 returning created_by",
    [HARIS, harisTask],
  ),
  GHULAM,
);
check(
  "rename a project I can't see",
  await column(
    HARIS,
    "update public.app_work_projects set name = 'x' where id = $1 returning id",
    [secret],
  ),
  [],
);

console.log("\n3. Added people, makers and leaving");
await as(
  GHULAM,
  "insert into public.app_work_task_people (task_id, person_id) values ($1, $2)",
  [hamzaTask, people.Hamna],
);
check("someone added sees it", await titles(HAMNA), ["Hamza one"]);
const made = await addTask(HAMNA, "Made by Hamna", drive, people.Hamza);
check("whoever makes a task still sees it", await titles(HAMNA), [
  "Hamza one",
  "Made by Hamna",
]);
check("and the person it is for", await titles(HAMZA), [
  "Hamza one",
  "No project",
  "Made by Hamna",
]);
check(
  "an empty project shows for its maker",
  [await addProject(HAMNA, "New one"), await projects(HAMNA)][1],
  ["Drive247", "New one"],
);
check("and for no other member", await projects(HARIS), ["Drive247"]);
await as(
  HARIS,
  "insert into public.app_work_task_people (task_id, person_id) values ($1, $2)",
  [harisTask, people.Haris],
);
check(
  "hand my task over and stay in its chat",
  await one(
    HARIS,
    "update public.app_work_tasks set person_id = $1 where id = $2 returning title",
    [people.Hamza, harisTask],
  ),
  "Haris one",
);
check("still see it", await titles(HARIS), ["Haris one"]);
await as(
  HARIS,
  "delete from public.app_work_task_people where task_id = $1 and person_id = $2",
  [harisTask, people.Haris],
);
check("leave, and it is gone", await titles(HARIS), []);
check("with its project", await projects(HARIS), []);
await as(
  GHULAM,
  "update public.app_work_tasks set person_id = $1 where id = $2",
  [people.Haris, harisTask],
);

console.log("\n4. Files");
const pathOf = (task, account) =>
  `task/${task}/${account}/11111111-1111-4111-8111-111111111111-a.pdf`;
const put = (user, bucket, path) =>
  as(user, "insert into storage.objects (bucket_id, name) values ($1, $2)", [
    bucket,
    path,
  ]);
check(
  "upload to my task",
  await put(HARIS, "app-work-files", pathOf(harisTask, HARIS)),
  [],
);
check(
  "upload to another task",
  await put(HARIS, "app-work-files", pathOf(hamzaTask, HARIS)),
  "refused 42501",
);
check(
  "a path that is not an id",
  await put(HARIS, "app-work-files", `task/nope/${HARIS}/a.pdf`),
  "refused 42501",
);
await put(HAMZA, "app-work-files", pathOf(hamzaTask, HAMZA));
const addFile = (user, task) =>
  one(user, "select public.app_work_task_files_add($1, $2)", [
    task,
    JSON.stringify([
      {
        path: pathOf(task, user),
        name: "a.pdf",
        type: "application/pdf",
        size: 1,
      },
    ]),
  ]);
check("list my file", await addFile(HARIS, harisTask), 1);
check("Hamza lists his", await addFile(HAMZA, hamzaTask), 1);
check("add to another task", await addFile(HARIS, hamzaTask), "refused P0001");
const files = "select count(*)::int from public.app_work_task_files";
check("Haris sees one file", await one(HARIS, files), 1);
check("the owner sees both", await one(GHULAM, files), 2);
const stored =
  "select count(*)::int from storage.objects where bucket_id = 'app-work-files'";
check("Haris can open one", await one(HARIS, stored), 1);
check("the owner can open both", await one(GHULAM, stored), 2);
const hamzaFile = (
  await db.query("select id from public.app_work_task_files where path = $1", [
    pathOf(hamzaTask, HAMZA),
  ])
).rows[0].id;
check(
  "delete someone else's file",
  await one(HARIS, "select public.app_work_task_file_delete($1)", [hamzaFile]),
  "refused P0001",
);
const logo = (project) =>
  `project/${project}/11111111-1111-4111-8111-111111111111.png`;
check(
  "logo on my project",
  await put(HARIS, "app-work-logos", logo(drive)),
  [],
);
check(
  "logo on another project",
  await put(HARIS, "app-work-logos", logo(secret)),
  "refused 42501",
);

console.log("\n5. Keys");
const saveKey = (user, project, name) =>
  one(user, "select public.app_work_secret_save($1, null, $2, 'value')", [
    project,
    name,
  ]);
const driveKey = await saveKey(GHULAM, drive, "DRIVE");
const secretKey = await saveKey(GHULAM, secret, "SECRET");
const list = (user, project) =>
  column(user, "select key from public.app_work_secret_list($1)", [project]);
const value = (user, key) =>
  one(user, "select public.app_work_secret_value($1)", [key]);
check("list on my project", await list(HARIS, drive), ["DRIVE"]);
check("read on my project", await value(HARIS, driveKey), "value");
check("list elsewhere", await list(HARIS, secret), "refused 42501");
check("read elsewhere", await value(HARIS, secretKey), "refused 42501");
check("save elsewhere", await saveKey(HARIS, secret, "X"), "refused 42501");
check(
  "delete elsewhere",
  await one(HARIS, "select public.app_work_secret_delete($1)", [secretKey]),
  "refused 42501",
);
check("the owner still reads it", await value(GHULAM, secretKey), "value");
const taskKey = await one(
  HAMZA,
  "select public.app_work_task_secret_save($1, null, 'TASK', 'value')",
  [hamzaTask],
);
check(
  "a task's key for the person on it",
  await value(HAMZA, taskKey),
  "value",
);
check("and for no one else", await value(HARIS, taskKey), "refused 42501");

console.log("\n6. Read only");
check(
  "can't change a task",
  await column(
    WAHEED,
    "update public.app_work_tasks set title = 'x' where id = $1 returning id",
    [hamzaTask],
  ),
  [],
);
check(
  "can't add one",
  await addTask(WAHEED, "x", null, people.Waheed),
  "refused 42501",
);
await db.query(
  "update public.app_profiles set tab_access = '{}' where id = $1",
  [WAHEED],
);
check("no tab, no tasks", await titles(WAHEED), []);
check(
  "no tab, no names",
  await column(WAHEED, "select name from public.app_work_people_list()"),
  [],
);

console.log("\n7. Priority and hours");
check(
  "a new task starts at medium with no hours",
  (
    await as(
      GHULAM,
      "select priority, expected_hours from public.app_work_tasks where id = $1",
      [made],
    )
  )[0],
  { priority: "medium", expected_hours: null },
);
for (const [name, sql] of [
  ["a priority that does not exist", "priority = 'huge'"],
  ["zero hours", "expected_hours = 0"],
  ["too many hours", "expected_hours = 1001"],
])
  check(
    name,
    await as(GHULAM, `update public.app_work_tasks set ${sql} where id = $1`, [
      made,
    ]),
    "refused 23514",
  );
await as(
  GHULAM,
  "update public.app_work_tasks set priority = 'urgent', expected_hours = 1.5 where id = $1",
  [loose],
);
check(
  "both show in the chat",
  await column(
    HAMZA,
    "select body from public.app_work_task_messages where task_id = $1 order by created_at, activity desc",
    [loose],
  ),
  [
    "changed the priority from Medium to Urgent",
    "set the expected hours to 1.5",
  ],
);

console.log("\n8. Inbox, numbers and who gets a message");
const [LINKED, SECOND_OWNER] = [6, 7].map(id);
for (const [account, name, role] of [
  [LINKED, "Six", "member"],
  [SECOND_OWNER, "Seven", "owner"],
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
  "update public.app_notifications set read_at = now() where read_at is null",
);
const say = (user, task, body) =>
  one(
    user,
    "insert into public.app_work_task_messages (task_id, body) values ($1, $2) returning id",
    [task, body],
  );
const inbox = async (user) =>
  (await one(user, "select public.app_message_inbox()")).chats.map((chat) => [
    chat.title ?? "Team chat",
    Number(chat.unread),
    chat.messages.map((message) => message.body),
  ]);
const readChat = (user, room) =>
  one(user, "select public.app_chat_read($1)", [room]);
const talk = await addTask(SECOND_OWNER, "Talk", drive, people.Haris);
await readChat(HARIS, talk);
await say(HARIS, talk, "first");
await say(HARIS, talk, "second");
check(
  "an owner who made the task gets its messages",
  await inbox(SECOND_OWNER),
  [["Talk", 2, ["first", "second"]]],
);
check("the writer does not", await inbox(HARIS), []);
check("an owner with no part in it does not", await inbox(GHULAM), []);
await as(
  SECOND_OWNER,
  "update public.app_work_tasks set status = 'done' where id = $1",
  [talk],
);
check("a status change is not a message", await inbox(HARIS), []);
check(
  "but it is in the bell",
  await one(
    HARIS,
    "select count(*)::int from public.app_notifications where read_at is null and kind = 'task_chat'",
  ),
  1,
);
await say(GHULAM, talk, "from the boss");
await readChat(GHULAM, talk);
await say(HARIS, talk, "third");
check("an owner who wrote there gets the answers", await inbox(GHULAM), [
  ["Talk", 1, ["third"]],
]);
check("someone else's chat stays unread", await readChat(HAMZA, talk), 0);
await one(
  HARIS,
  "insert into public.app_team_messages (body) values ('hello all') returning id",
);
check("team chat and tasks in one list, newest first", await inbox(GHULAM), [
  ["Team chat", 1, ["hello all"]],
  ["Talk", 1, ["third"]],
]);

console.log("\n9. Seen");
const seenBy = async (user, room) =>
  (await as(user, "select * from public.app_chat_here($1)", [room]))
    .filter((person) => person.read_at)
    .map((person) => person.name)
    .sort();
check("opening clears the alerts", (await readChat(GHULAM, talk)) > 0, true);
check("and the inbox", await inbox(GHULAM), [["Team chat", 1, ["hello all"]]]);
check("Haris sees who opened it", await seenBy(HARIS, talk), ["Boss", "One"]);
check("someone not on the task sees nothing", await seenBy(HAMZA, talk), []);
check("team chat is kept apart", await seenBy(HARIS, "team"), []);
await readChat(GHULAM, "team");
await readChat(GHULAM, "team");
check("opened twice counts once", await seenBy(HARIS, "team"), ["Boss"]);
check(
  "the table itself is closed",
  await as(HARIS, "select * from public.app_chat_reads"),
  "refused 42501",
);
check(
  "so is the list of devices",
  await one(HARIS, "select public.app_push_quiet($1, null)", [GHULAM]),
  "refused 42501",
);

console.log("\n10. Resources on a project");
const projectPath = (project, account) =>
  `project/${project}/${account}/22222222-2222-4222-8222-222222222222-b.pdf`;
const addProjectFile = (user, project) =>
  one(user, "select public.app_work_project_files_add($1, $2)", [
    project,
    JSON.stringify([{ path: projectPath(project, user), name: "b.pdf" }]),
  ]);
check(
  "upload to my project",
  await put(HARIS, "app-work-files", projectPath(drive, HARIS)),
  [],
);
check(
  "upload to another project",
  await put(HARIS, "app-work-files", projectPath(secret, HARIS)),
  "refused 42501",
);
check("list it", await addProjectFile(HARIS, drive), 1);
check(
  "list it elsewhere",
  await addProjectFile(HARIS, secret),
  "refused P0001",
);
const projectFiles =
  "select id from public.app_work_task_files where project_id = $1";
check(
  "Hamza has a task there, so he sees it",
  (await column(HAMZA, projectFiles, [drive])).length,
  1,
);
const [projectFile] = await column(HARIS, projectFiles, [drive]);
const removeProjectFile = (user) =>
  one(user, "select public.app_work_project_file_delete($1)", [projectFile]);
check(
  "view only can not remove it",
  await removeProjectFile(WAHEED),
  "refused 42501",
);
check(
  "no part in it, not found",
  await removeProjectFile(LINKED),
  "refused P0001",
);
check(
  "the task function does not take it",
  await one(HARIS, "select public.app_work_task_file_delete($1)", [
    projectFile,
  ]),
  "refused P0001",
);
check("remove it", await removeProjectFile(HAMZA), projectPath(drive, HARIS));
check(
  "links on my project",
  await one(
    HARIS,
    "update public.app_work_projects set links = 'https://a.test' where id = $1 returning links",
    [drive],
  ),
  "https://a.test",
);
check(
  "links on another project",
  await column(
    HARIS,
    "update public.app_work_projects set links = 'x' where id = $1 returning id",
    [secret],
  ),
  [],
);

console.log(`\n${pass} passed, ${fail} failed`);
await db.close();
process.exit(fail ? 1 : 0);
