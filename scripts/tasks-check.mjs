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

console.log("\n11. Every change tells the others");
const team = await addTask(
  GHULAM,
  "Team task",
  drive,
  people.Haris,
  people.Hamza,
);
await as(
  GHULAM,
  "insert into public.app_work_task_people (task_id, person_id) values ($1, $2)",
  [team, people.Ghulam],
);
await db.query(
  "update public.app_work_tasks set created_at = now() - interval '1 hour' where id = $1",
  [team],
);
const quiet = () =>
  db.query(
    "update public.app_notifications set read_at = now() where read_at is null",
  );
const news = async () => {
  const { rows } = await db.query(
    "select p.full_name as name, n.body from public.app_notifications n join public.app_profiles p on p.id = n.profile_id where n.read_at is null and n.kind like 'task_%' order by 1, 2",
  );
  await quiet();
  return rows.map((row) => [row.name, row.body]);
};
await quiet();
const setTask = (column, value) => (user) =>
  as(
    user,
    `update public.app_work_tasks set ${column} = $1 where id = $2 returning id`,
    [value, team],
  );
let teamKey;
let teamFile;
for (const [name, change, line] of [
  ["title", setTask("title", "Team work"), 'renamed the task to "Team work"'],
  ["title again", setTask("title", "Team"), 'renamed the task to "Team"'],
  ["description", setTask("description", "one"), "updated the description"],
  [
    "description again",
    setTask("description", "two"),
    "updated the description",
  ],
  [
    "status",
    setTask("status", "in_progress"),
    "changed the status from To do to In progress",
  ],
  [
    "priority",
    setTask("priority", "high"),
    "changed the priority from Medium to High",
  ],
  ["hours", setTask("expected_hours", 2), "set the expected hours to 2"],
  ["hours again", setTask("expected_hours", 3), "set the expected hours to 3"],
  ["project", setTask("project_id", null), "took the task out of Drive247"],
  [
    "a link",
    setTask("links", "https://a.test"),
    "added a link: https://a.test",
  ],
  [
    "a file",
    async (user) => {
      await put(user, "app-work-files", pathOf(team, user));
      await addFile(user, team);
      [teamFile] = await column(
        user,
        "select id from public.app_work_task_files where task_id = $1",
        [team],
      );
    },
    "added a file: a.pdf",
  ],
  [
    "a file taken out",
    (user) =>
      one(user, "select public.app_work_task_file_delete($1)", [teamFile]),
    "removed a file: a.pdf",
  ],
  [
    "a key",
    async (user) => {
      teamKey = await one(
        user,
        "select public.app_work_task_secret_save($1, null, 'NEW', 'value')",
        [team],
      );
    },
    "added the key NEW",
  ],
  [
    "a key taken out",
    (user) => one(user, "select public.app_work_secret_delete($1)", [teamKey]),
    "removed the key NEW",
  ],
]) {
  await change(HARIS);
  check(`${name}: the other two are told, not him`, await news(), [
    ["Boss", `One ${line}`],
    ["Two", `One ${line}`],
  ]);
}
await setTask("status", "done")(GHULAM);
check("the boss changes it: the other two are told", await news(), [
  ["One", "Boss changed the status from In progress to Done"],
  ["Two", "Boss changed the status from In progress to Done"],
]);

await as(
  GHULAM,
  "insert into public.app_work_task_people (task_id, person_id) values ($1, $2)",
  [team, people.Hamna],
);
check("someone added to the chat", await news(), [
  ["Four", "Boss added you to the chat"],
  ["One", "Boss added Hamna to the chat"],
  ["Two", "Boss added Hamna to the chat"],
]);
check("and it is not a message", await inbox(HARIS), []);
await as(
  GHULAM,
  "delete from public.app_work_task_people where task_id = $1 and person_id = $2",
  [team, people.Hamna],
);
check("someone taken out of the chat", await news(), [
  ["Four", "Boss took you off this task"],
  ["One", "Boss removed Hamna from the chat"],
  ["Two", "Boss removed Hamna from the chat"],
]);
await setTask("person_id", people.Hamna)(GHULAM);
check("given to someone else", await news(), [
  ["Four", "Boss gave you this task"],
  ["One", "Boss took you off this task"],
  ["Two", "Boss assigned the task to Hamna"],
]);
await setTask("manager_id", people.Hamna)(GHULAM);
check("a new manager who is already on it", await news(), [
  ["Four", "Boss made Hamna the manager"],
  ["Two", "Boss took you off this task"],
]);
await one(GHULAM, "delete from public.app_work_tasks where id = $1", [team]);
check("a deleted task", await news(), [["Four", "Boss deleted this task"]]);
const fresh = await addTask(GHULAM, "Fresh", drive, people.Haris);
await as(
  GHULAM,
  "insert into public.app_work_task_people (task_id, person_id) values ($1, $2)",
  [fresh, people.Hamza],
);
check("people picked while making it: one alert each", await news(), [
  ["One", "Boss gave you this task"],
  ["Two", "Boss added you to the chat"],
]);

console.log("\n12. Projects in the sidebar");
const marks = async (user) =>
  (
    await as(
      user,
      "select p.name, m.visits, m.pinned_at is not null as pinned from public.app_work_project_marks m join public.app_work_projects p on p.id = m.project_id order by 1",
    )
  ).map((row) => [row.name, row.visits, row.pinned]);
const visit = (user, project) =>
  one(user, "select public.app_work_project_visit($1)", [project]);
const pin = (user, project, on) =>
  one(user, "select public.app_work_project_pin($1, $2)", [project, on]);
await visit(GHULAM, drive);
await visit(GHULAM, drive);
await visit(GHULAM, secret);
await pin(GHULAM, secret, true);
check("visits and pins are kept", await marks(GHULAM), [
  ["Drive247", 2, false],
  ["Secret", 1, true],
]);
check("each person has their own", await marks(HARIS), []);
await pin(GHULAM, secret, false);
check("unpin", await marks(GHULAM), [
  ["Drive247", 2, false],
  ["Secret", 1, false],
]);
await visit(HARIS, secret);
await pin(HARIS, secret, true);
check("nothing for a project they can not see", await marks(HARIS), []);
check(
  "the table can not be written to",
  await as(
    HARIS,
    "insert into public.app_work_project_marks (profile_id, project_id, visits) values ($1, $2, 99)",
    [HARIS, drive],
  ),
  "refused 42501",
);

console.log("\n13. Private notes");
const NOTE = "a0000000-0000-4000-8000-000000000001";
const saveNote = (user, body, note = NOTE) =>
  as(
    user,
    "insert into public.app_private_notes (id, body) values ($1, $2) on conflict (id) do update set id = excluded.id, body = excluded.body returning body",
    [note, body],
  );
const notes = async (user) =>
  as(user, "select body from public.app_private_notes order by body");
check("a member writes one", await saveNote(HARIS, "Call the bank"), [
  { body: "Call the bank" },
]);
check("saving again changes the same note", await saveNote(HARIS, "Call mum"), [
  { body: "Call mum" },
]);
check("they read it", await notes(HARIS), [{ body: "Call mum" }]);
check("another member does not", await notes(HAMZA), []);
check("not even the Super Admin", await notes(GHULAM), []);
check(
  "the Super Admin can not write over it",
  await saveNote(GHULAM, "Changed"),
  "refused 42501",
);
check(
  "nor delete it",
  await as(
    GHULAM,
    "delete from public.app_private_notes where id = $1 returning id",
    [NOTE],
  ),
  [],
);
check(
  "a note can not be written for someone else",
  await as(
    HAMZA,
    "insert into public.app_private_notes (profile_id, body) values ($1, 'From you')",
    [HARIS],
  ),
  "refused 42501",
);
check(
  "an empty note is refused",
  await saveNote(HAMZA, "  ", "a0000000-0000-4000-8000-000000000002"),
  "refused 23514",
);
check(
  "a person who can only read tabs still has notes",
  await saveNote(WAHEED, "Mine", "a0000000-0000-4000-8000-000000000003"),
  [{ body: "Mine" }],
);
check(
  "they delete their own",
  (
    await as(
      HARIS,
      "delete from public.app_private_notes where id = $1 returning id",
      [NOTE],
    )
  ).length,
  1,
);
check("and it is gone", await notes(HARIS), []);

console.log("\n14. Task IDs");
const codeOf = async (task) =>
  (
    await db.query(
      "select private.work_code(project_id, project_number, number) as code from public.app_work_tasks where id = $1",
      [task],
    )
  ).rows[0].code;
const setCode = (user, project, code) =>
  one(
    user,
    "update public.app_work_projects set code = $2 where id = $1 returning code",
    [project, code],
  );
const alpha = await addProject(GHULAM, "Zebra");
const alphaTwin = await addProject(GHULAM, "Zebra two");
check(
  "two projects that sound the same get their own ID",
  (
    await db.query(
      "select code from public.app_work_projects where id = any ($1) order by created_at, name",
      [[alpha, alphaTwin]],
    )
  ).rows.map((row) => row.code),
  ["ZT", "ZET"],
);
const zebra = await addTask(GHULAM, "Z one", alpha, people.Haris);
const zebraTwo = await addTask(GHULAM, "Z two", alpha, people.Haris);
const twin = await addTask(GHULAM, "Twin one", alphaTwin, people.Haris);
check(
  "each project counts on its own",
  [await codeOf(zebra), await codeOf(zebraTwo), await codeOf(twin)],
  ["ZT-1", "ZT-2", "ZET-1"],
);
check("a task without a project", (await codeOf(loose)).slice(0, 2), "T-");
check("the ID can be changed", await setCode(GHULAM, alphaTwin, "zbr"), "ZBR");
check("its tasks follow", await codeOf(twin), "ZBR-1");
check(
  "not to one that is taken",
  await setCode(GHULAM, alphaTwin, "ZT"),
  "refused 23505",
);
await db.query("delete from public.app_work_tasks where id = $1", [zebraTwo]);
check(
  "a number is never used again",
  await codeOf(await addTask(GHULAM, "Z three", alpha, people.Haris)),
  "ZT-3",
);

console.log("\n15. Onboarding");
const guide = (user, seen, text) =>
  one(user, "select public.app_work_onboarding_guide($1, $2, $3)", [
    alpha,
    JSON.stringify({ type: "doc", content: [{ type: "paragraph", text }] }),
    seen,
  ]);
const firstSave = await guide(GHULAM, null, "Rules");
check("the Super Admin writes the guide", firstSave !== null, true);
const readsGuide = async (user) =>
  (await as(user, "select project_id from public.app_work_onboarding")).length;
check(
  "people on the project read it, others do not",
  [await readsGuide(HARIS), await readsGuide(HAMNA)],
  [1, 0],
);
check(
  "someone who is not on the project cannot write it",
  await guide(HAMNA, null, "x"),
  "refused 42501",
);
check(
  "an old copy does not replace a newer one",
  await guide(GHULAM, "2020-01-01", "x"),
  null,
);

console.log(`\n${pass} passed, ${fail} failed`);
await db.close();
process.exit(fail ? 1 : 0);
