// Interview hours, the invite email and who may touch them.
// Runs on a throwaway database.
import { openPortalDb } from "./portal-local/database.mjs";
import {
  EMAILS,
  emailTexts,
  fillWords,
  missingAnswer,
  parseAnswers,
  parseCampaign,
  parseHours,
  parseEmails,
} from "../lib/hiring/fields.ts";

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
const [OWNER, NONE, INTERVIEWER, VIEWER, ADMIN] = [1, 2, 3, 4, 5].map(id);
for (const [account, name, role] of [
  [OWNER, "Boss", "owner"],
  [NONE, "None", "member"],
  [INTERVIEWER, "Interviewer", "member"],
  [VIEWER, "Viewer", "member"],
  [ADMIN, "Admin", "owner"],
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
  "update public.app_profiles set member_type = 'admin', tab_access = $2 where id = $1",
  [ADMIN, JSON.stringify({ hiring: "write" })],
);

async function run(role, user, sql, values) {
  try {
    return await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: user, role }),
      ]);
      await tx.exec(`set local role ${role}`);
      return (await tx.query(sql, values)).rows;
    });
  } catch (error) {
    return `refused ${error.code}`;
  }
}
// Runs as that account, the way the live API does. Errors come back as text.
const as = (user, sql, values = []) => run("authenticated", user, sql, values);
const first = (rows) =>
  typeof rows === "string" ? rows : Object.values(rows[0] ?? {})[0];
const one = async (...args) => first(await as(...args));
const server = async (sql, values = []) =>
  first(await run("service_role", null, sql, values));
const value = async (sql, values = []) =>
  first((await db.query(sql, values)).rows);

const campaign = (title) =>
  value(
    "insert into public.app_hiring_campaigns (slug, title, created_by) values ($1, $2, $3) returning id",
    [title.toLowerCase().replace(/ /g, "-"), title, OWNER],
  );
const EDITOR = await campaign("Video Editor");
const DESIGNER = await campaign("Graphic Designer");
for (const [where, who, change] of [
  [EDITOR, INTERVIEWER, true],
  [DESIGNER, INTERVIEWER, true],
  [EDITOR, VIEWER, false],
])
  await db.query(
    "insert into public.app_hiring_access (campaign_id, profile_id, can_change) values ($1, $2, $3)",
    [where, who, change],
  );

const AFTERNOON = { 1: [["14:00", "18:00"]] };
const save = (who, where, week, minutes = 30) =>
  one(who, "select public.app_hiring_hours_save($1, $2, $3)", [
    where,
    minutes,
    JSON.stringify(week),
  ]);
const hoursOf = (who, where) =>
  value(
    "select hours from public.app_hiring_hours where person_id = $1 and campaign_id = $2",
    [who, where],
  );

console.log("\n1. Who may set interview hours");
check("no access", await save(NONE, EDITOR, AFTERNOON), "refused 42501");
check("only views", await save(VIEWER, EDITOR, AFTERNOON), "refused 42501");
check("interviewer", await save(INTERVIEWER, EDITOR, AFTERNOON), { ok: true });
check("Admin with the Hiring tab", await save(ADMIN, EDITOR, AFTERNOON), {
  ok: true,
});
check("Super Admin", await save(OWNER, EDITOR, AFTERNOON), { ok: true });
check(
  "nobody writes the table directly",
  await as(
    INTERVIEWER,
    "insert into public.app_hiring_hours (campaign_id, person_id, minutes, hours) values ($1, $2, 30, '{}')",
    [EDITOR, OWNER],
  ),
  "refused 42501",
);
const seen = (who) =>
  one(who, "select count(*)::int from public.app_hiring_hours");
check(
  "no access sees no hours, the others see them",
  [await seen(NONE), await seen(VIEWER), await seen(OWNER)],
  [0, 3, 3],
);

console.log("\n2. Hours that make no sense");
for (const [name, week] of [
  ["ends before it starts", { 1: [["18:00", "14:00"]] }],
  ["no such time", { 1: [["25:00", "26:00"]] }],
  ["no such day", { 9: [["14:00", "18:00"]] }],
  ["not a list", { 1: "14:00" }],
])
  check(name, await save(INTERVIEWER, EDITOR, week), "refused 22023");
check(
  "an odd length",
  await save(INTERVIEWER, EDITOR, AFTERNOON, 37),
  "refused 23514",
);

console.log("\n3. No overlap between campaigns");
check(
  "the same hours on a second campaign",
  await save(INTERVIEWER, DESIGNER, { 1: [["17:30", "19:00"]] }),
  { ok: false, to: "18:00", day: "1", from: "14:00", title: "Video Editor" },
);
check("nothing was saved", await hoursOf(INTERVIEWER, DESIGNER), undefined);
check(
  "right after them is fine",
  await save(INTERVIEWER, DESIGNER, { 1: [["18:00", "19:00"]] }),
  { ok: true },
);
check(
  "another day is fine",
  await save(INTERVIEWER, DESIGNER, { 2: [["14:00", "18:00"]] }),
  { ok: true },
);
check(
  "someone else may have the same hours",
  await hoursOf(ADMIN, EDITOR),
  AFTERNOON,
);
await db.query(
  "update public.app_hiring_campaigns set is_open = false where id = $1",
  [EDITOR],
);
check(
  "a closed campaign is not in the way",
  await save(INTERVIEWER, DESIGNER, AFTERNOON),
  { ok: true },
);
await save(INTERVIEWER, DESIGNER, {});
check(
  "no hours takes them away",
  await hoursOf(INTERVIEWER, DESIGNER),
  undefined,
);
await db.query(
  "update public.app_hiring_campaigns set is_open = true where id = $1",
  [EDITOR],
);

console.log("\n4. The invite email");
const sender = (who) =>
  one(who, "select public.app_hiring_sender($1)", [EDITOR]);
check("from whoever made the campaign", await sender(INTERVIEWER), "Boss");
const rename = (who) =>
  as(
    who,
    "update public.app_hiring_campaigns set invite_from = 'Ghulam' where id = $1 returning invite_from",
    [EDITOR],
  );
check("an interviewer cannot change it", await rename(INTERVIEWER), []);
check("Super Admin can", await rename(OWNER), [{ invite_from: "Ghulam" }]);
check("the new name is used", await sender(INTERVIEWER), "Ghulam");
check("no access reads no name", await sender(NONE), null);
const emails = (texts = {}) =>
  parseEmails({ from: "Ghulam", texts: { ...emailTexts({}), ...texts } });
const { subject: INVITE_SUBJECT, body: INVITE_BODY } = EMAILS.invite;
check("the original words pass, and nothing is kept of them", emails().value, {
  from: "Ghulam",
  texts: {},
});
const wrong = (kind, body) => emails({ [kind]: { subject: "Hi", body } });
check(
  "an invite without the link is refused",
  wrong("invite", INVITE_BODY.replace("[link]", "")).kind,
  "invite",
);
check(
  "a word in brackets this email does not have is refused",
  [
    wrong("invite", `${INVITE_BODY} [salary]`).ok,
    wrong("withdrawn", "Sorry, [when]").ok,
  ],
  [false, false],
);
const changed = { booked: { subject: "See you", body: "On [when]" } };
check("only the changed one is kept", emails(changed).value.texts, changed);
const keep = (who) =>
  as(
    who,
    "update public.app_hiring_campaigns set emails = $2 where id = $1 returning true as saved",
    [EDITOR, JSON.stringify(changed)],
  );
check(
  "an interviewer cannot change the templates",
  await keep(INTERVIEWER),
  [],
);
check("Super Admin can", await keep(OWNER), [{ saved: true }]);
check(
  "the others stay the original",
  [emailTexts(changed).booked.subject, emailTexts(changed).invite.subject],
  ["See you", INVITE_SUBJECT],
);
check(
  "words are filled in",
  fillWords("Hi [first name], [role]", {
    "first name": "Sana",
    role: "Editor",
  }),
  "Hi Sana, Editor",
);

console.log("\n5. An invite uses the hours");
const applicant = await value(
  "insert into public.app_hiring_applications (campaign_id, full_name, email, phone, cv_path, cv_name, cv_size, cv_type) values ($1, 'Sana', 'sana@check.test', '+923001234567', 'a/b.pdf', 'b.pdf', 10, 'pdf') returning id",
  [EDITOR],
);
const invite = (extra = {}) =>
  server("select public.app_hiring_booking_create($1)", [
    JSON.stringify({
      application_id: applicant,
      campaign_id: EDITOR,
      interviewer_id: INTERVIEWER,
      interviewer_kind: "team",
      interviewer_name: "Interviewer",
      token: "t".repeat(32),
      duration_minutes: 30,
      timezone: "Asia/Karachi",
      from_date: "2027-01-04",
      to_date: "2027-01-18",
      weekdays: [1],
      day_from: "14:00",
      day_to: "18:00",
      created_by: OWNER,
      ...extra,
    }),
  ]);
const read = async (token) => {
  const found = await server("select public.app_hiring_booking_get($1)", [
    token,
  ]);
  return [
    found?.usesHours,
    found?.hours ?? null,
    found?.senderName,
    found?.emails?.booked?.subject,
  ];
};
await invite({ uses_hours: true });
check("with the hours as they are now", await read("t".repeat(32)), [
  true,
  AFTERNOON,
  "Ghulam",
  "See you",
]);
await invite({ token: "o".repeat(32) });
check(
  "an invite from before keeps its own days",
  (await read("o".repeat(32)))[0],
  false,
);
check(
  "nobody signed in makes one directly",
  await as(OWNER, "select public.app_hiring_booking_create('{}')"),
  "refused 42501",
);

console.log("\n6. Leaving a campaign");
await db.query(
  "update public.app_hiring_access set can_change = false where profile_id = $1 and campaign_id = $2",
  [INTERVIEWER, EDITOR],
);
check(
  "only viewing now: the hours go",
  await hoursOf(INTERVIEWER, EDITOR),
  undefined,
);
check("the others keep theirs", await hoursOf(ADMIN, EDITOR), AFTERNOON);

console.log("\n7. What the form sends");
const form = (week, minutes = 30) =>
  parseHours({ campaignId: EDITOR, minutes, hours: week }).ok;
check("good hours", form({ 1: [["14:00", "18:00"]] }), true);
check("ends before it starts", form({ 1: [["18:00", "14:00"]] }), false);
check("shorter than one interview", form({ 1: [["14:00", "14:15"]] }), false);
check(
  "two times of a day overlap",
  form({
    1: [
      ["14:00", "16:00"],
      ["15:00", "18:00"],
    ],
  }),
  false,
);

console.log("\n8. Questions on the apply form");
const ask = (who, where, questions) =>
  as(
    who,
    "update public.app_hiring_campaigns set questions = $2 where id = $1 returning true as saved",
    [where, questions === null ? null : JSON.stringify(questions)],
  );
const asked = async (slug) =>
  (await server("select public.app_hiring_role($1)", [slug])).questions;
let network = 0;
const person = (email, extra) => {
  network += 1;
  return JSON.stringify({
    campaign_id: DESIGNER,
    full_name: "Sana",
    email,
    phone: "+92 300 1234567",
    city: "Lahore",
    cv_path: `q/${network}.pdf`,
    cv_name: "b.pdf",
    cv_size: 10,
    cv_type: "pdf",
    ip_hash: `network-${network}`,
    added_by: OWNER,
    ...extra,
  });
};
const apply = (email, extra) =>
  server("select public.app_hiring_apply($1)", [person(email, extra)]);
const addByHand = (email, extra) =>
  server("select public.app_hiring_add($1)", [person(email, extra)]);
const stored = async (email) =>
  (
    await db.query(
      "select answers, note from public.app_hiring_applications where email = $1",
      [email],
    )
  ).rows[0];
const ASKED = [
  { id: "a", text: "Why you?", required: true },
  { id: "b", text: "Notice period?", required: false },
];

check("no questions to start with", await asked("graphic-designer"), []);
await db.query(
  "update public.app_hiring_campaigns set question = 'Why you?' where id = $1",
  [DESIGNER],
);
check(
  "the one question from before still asks",
  await asked("graphic-designer"),
  [{ id: "first", text: "Why you?", required: true }],
);
check(
  "an older page with no answer",
  await apply("old@check.test"),
  "refused P0001",
);
await apply("old@check.test", { note: "I draw" });
check("an older page with its answer", await stored("old@check.test"), {
  answers: null,
  note: "I draw",
});
check(
  "an interviewer cannot change them",
  await ask(INTERVIEWER, DESIGNER, ASKED),
  [],
);
check("Super Admin can", await ask(OWNER, DESIGNER, ASKED), [{ saved: true }]);
check("Admin with the Hiring tab can", await ask(ADMIN, DESIGNER, ASKED), [
  { saved: true },
]);
check(
  "no more than 20",
  await ask(OWNER, DESIGNER, Array(21).fill(ASKED[0])),
  "refused 23514",
);
check("both are asked, in order", await asked("graphic-designer"), ASKED);
check(
  "a required one left empty",
  await apply("new@check.test", {
    answers: [
      { id: "a", answer: "  " },
      { id: "b", answer: "Now" },
    ],
  }),
  "refused P0001",
);
check("nothing was stored", await stored("new@check.test"), undefined);
await apply("new@check.test", { answers: [{ id: "a", answer: "I draw" }] });
check(
  "an optional one may be empty",
  (await stored("new@check.test")).answers,
  [{ answer: "I draw", question: "Why you?" }],
);
await apply("new@check.test", {
  answers: [
    { id: "x", answer: "Not asked" },
    { id: "b", answer: "Now" },
    { id: "a", answer: "I draw a lot" },
  ],
});
check(
  "sent again: newer answers, in the campaign's order, nothing extra",
  (await stored("new@check.test")).answers,
  [
    { answer: "I draw a lot", question: "Why you?" },
    { answer: "Now", question: "Notice period?" },
  ],
);
await addByHand("hand@check.test", { answers: [], note: "From WhatsApp" });
check("added by hand needs no answers", await stored("hand@check.test"), {
  answers: [],
  note: "From WhatsApp",
});
await addByHand("new@check.test", { answers: [], note: "" });
check(
  "added again with blanks keeps their answers",
  (await stored("new@check.test")).answers.length,
  2,
);
await addByHand("old@check.test", { answers: [], note: "Called them" });
check("an older answer moves out of the note", await stored("old@check.test"), {
  answers: [{ answer: "I draw", question: "Why you?" }],
  note: "Called them",
});
await ask(OWNER, DESIGNER, []);
check("all taken away", await asked("graphic-designer"), []);
check(
  "then nothing is needed",
  typeof (await apply("free@check.test", { answers: [] })),
  "object",
);
const saved = parseCampaign({
  title: "Designer",
  questions: [...ASKED, { id: "c", text: "  " }, { id: "a", text: "Twice" }],
});
check("empty rows are dropped", saved.value.questions, ASKED);
check(
  "the form names the one that is missing",
  [
    missingAnswer(ASKED, parseAnswers([{ id: "a", answer: " " }]))?.id,
    missingAnswer(ASKED, parseAnswers([{ id: "a", answer: "Yes" }]))?.id,
  ],
  ["a", undefined],
);

console.log(`\n${pass} passed, ${fail} failed`);
await db.close();
process.exit(fail ? 1 : 0);
