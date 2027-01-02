// Shared by the careers page (in the browser), the apply route and the Hiring
// tab, so a person sees the same message the server would send back.

export const CV_MAX = 30 * 1024 * 1024;
export const CV_MAX_LABEL = "30 MB";
export const CV_ACCEPT =
  ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type CvType = "pdf" | "doc" | "docx";

export const CV_MIME: Record<CvType, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export const WORK_TYPES = [
  "Full-time",
  "Part-time",
  "Internship",
  "Contract",
] as const;

export type ApplicationStatus =
  "new" | "shortlisted" | "interview" | "rejected" | "hired";

export const STATUSES: { value: ApplicationStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "interview", label: "Interview" },
  { value: "rejected", label: "Rejected" },
  { value: "hired", label: "Hired" },
];

export const isStatus = (value: unknown): value is ApplicationStatus =>
  STATUSES.some((status) => status.value === value);

export type ApplyInput = {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  link: string;
  note: string;
};

// What a campaign asks on the apply form, next to the usual fields.
export type ApplyQuestion = { id: string; text: string; required: boolean };
export type ApplyAnswer = { question: string; answer: string };
export type SentAnswer = { id: string; answer: string };

export const QUESTIONS_MAX = 20;

export type ApplyField = keyof ApplyInput | "cv" | `answer-${string}`;

type Parsed =
  | { ok: true; value: ApplyInput }
  | { ok: false; error: string; field: ApplyField };

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

// Strips control characters (line breaks too, except in the note) so nothing
// pasted in can reach an email header or break the layout.
const line = (value: unknown, max: number) =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";

const block = (value: unknown, max: number) =>
  typeof value === "string"
    ? value
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, max)
    : "";

export function cleanLink(value: string): string | null {
  if (!value) return "";
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || !url.hostname.includes("."))
      return null;
    return url.toString().slice(0, 300);
  } catch {
    return null;
  }
}

export function parseApplication(raw: Record<string, unknown>): Parsed {
  const fullName = line(raw.fullName, 120);
  const email = line(raw.email, 254).toLowerCase();
  const phone = line(raw.phone, 40);
  const city = line(raw.city, 80);
  // A link that does not parse is kept as they typed it, never refused;
  // the dashboard only makes real web addresses clickable.
  const typed = line(raw.link, 300);
  const link = cleanLink(typed) ?? typed;
  const note = block(raw.note, 3000);

  if (fullName.length < 2)
    return { ok: false, error: "Add your full name.", field: "fullName" };
  if (!EMAIL.test(email))
    return {
      ok: false,
      error: "Add an email we can reply to.",
      field: "email",
    };
  if (phone.replace(/\D/g, "").length < 7)
    return {
      ok: false,
      error: "Add a phone number we can call.",
      field: "phone",
    };
  const pakistani = pakistaniPhone(phone);
  if (!pakistani) return { ok: false, error: PAKISTAN_ONLY, field: "phone" };
  const cityProblem = checkCity(city);
  if (cityProblem) return { ok: false, error: cityProblem, field: "city" };
  return {
    ok: true,
    value: { fullName, email, phone: pakistani, city: HIRING_CITY, link, note },
  };
}

// We hire in Lahore only (Ghulam, 2 Jan 2027). The careers form and the
// dashboard's "Add applicant" ask for the city from the list below, and the
// database refuses any other city too. Applications from before this have no
// city; they stay as they are.
export const HIRING_CITY = "Lahore";

export const LAHORE_ONLY =
  "We're only accepting candidates based in Lahore right now.";

// What both forms offer. Only HIRING_CITY gets through.
export const CITIES = [
  "Lahore",
  "Karachi",
  "Islamabad",
  "Rawalpindi",
  "Faisalabad",
  "Multan",
  "Gujranwala",
  "Sialkot",
  "Peshawar",
  "Quetta",
  "Hyderabad",
  "Bahawalpur",
  "Sargodha",
  "Sahiwal",
  "Another city",
] as const;

// The message to show for a city, or null when it is fine.
export function checkCity(city: string) {
  if (!city.trim()) return "Pick a city.";
  return city.trim().toLowerCase() === HIRING_CITY.toLowerCase()
    ? null
    : LAHORE_ONLY;
}

// We hire from Pakistan only (Ghulam, 1 Jan 2027). The database refuses any
// number not stored as "+92 …" too, and hides older ones from abroad.
export const PAKISTAN_ONLY =
  "We're only accepting candidates from Pakistan right now. Use a Pakistani number, like 0300 1234567.";

// Any usual way of writing a Pakistani number works: +92 300 1234567,
// 0092 300 1234567, 92 300 1234567, 0300-1234567, 3001234567, and landlines
// like 042 35123456. Returned as "+92 300 1234567"; null when not Pakistani.
export function pakistaniPhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  let national: string | null = null;
  if (/^\s*(\+|00)/.test(value)) {
    const rest = digits.replace(/^00/, "");
    if (rest.startsWith("92")) national = rest.slice(2);
  } else if (digits.startsWith("92") && digits.length >= 11) {
    national = digits.slice(2);
  } else if (digits.startsWith("0")) {
    national = digits;
  } else if (/^3\d{9}$/.test(digits)) {
    national = digits;
  }
  if (national === null) return null;
  national = national.replace(/^0/, "");
  // Mobiles are 3xx and seven more digits; landlines never start with 3.
  if (/^3\d{9}$/.test(national))
    return `+92 ${national.slice(0, 3)} ${national.slice(3)}`;
  if (/^[24-9]\d{8,9}$/.test(national)) return `+92 ${national}`;
  return null;
}

export const ANSWER_NEEDED = "Answer every question marked * before you send.";

export const answerField = (id: string) => `answer-${id}` as const;

// What was typed for each question, as the server takes it.
export function parseAnswers(raw: unknown): SentAnswer[] {
  return (Array.isArray(raw) ? raw : [])
    .slice(0, QUESTIONS_MAX)
    .map((item) => ({
      id: line(item?.id, 60),
      answer: block(item?.answer, 3000),
    }))
    .filter((item) => item.id && item.answer);
}

// The first required question without an answer.
export function missingAnswer(questions: ApplyQuestion[], sent: SentAnswer[]) {
  return questions.find(
    (item) => item.required && !sent.some((one) => one.id === item.id),
  );
}

export function questionsOf(value: unknown): ApplyQuestion[] {
  return (Array.isArray(value) ? value : [])
    .map((item) => ({
      id: String(item?.id ?? ""),
      text: String(item?.text ?? ""),
      required: item?.required === true,
    }))
    .filter((item) => item.id && item.text);
}

// Only size here: what the file really is gets checked from its contents on
// the server, so a CV with an odd name or no extension still gets in.
export function checkCvFile(file: { name: string; size: number }) {
  if (!file.size) return "Attach your CV.";
  if (file.size > CV_MAX) return `Your CV can be up to ${CV_MAX_LABEL}.`;
  return null;
}

export function fileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Campaigns, from the Hiring tab.

export type CampaignInput = {
  title: string;
  location: string;
  workType: string;
  about: string;
  questions: ApplyQuestion[];
};

export function parseCampaign(
  raw: Partial<CampaignInput>,
): { ok: true; value: CampaignInput } | { ok: false; message: string } {
  const title = line(raw.title, 120);
  const location = line(raw.location, 120);
  const workType = line(raw.workType, 60);
  const about = block(raw.about, 8000);
  if (title.length < 2) return { ok: false, message: "Add the role's title." };
  // Empty rows are dropped, and every question keeps its own id.
  const questions: ApplyQuestion[] = [];
  for (const item of Array.isArray(raw.questions) ? raw.questions : []) {
    const text = line(item?.text, 500);
    if (!text) continue;
    const id = /^[\w-]{1,60}$/.test(String(item.id)) ? String(item.id) : "";
    if (!id || questions.some((one) => one.id === id)) continue;
    questions.push({ id, text, required: item.required === true });
  }
  if (questions.length > QUESTIONS_MAX)
    return { ok: false, message: `Keep it to ${QUESTIONS_MAX} questions.` };
  return { ok: true, value: { title, location, workType, about, questions } };
}

export function slugFor(title: string) {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 70)
      .replace(/-+$/g, "") || "role";
  const tail = Array.from(
    crypto.getRandomValues(new Uint8Array(4)),
    (byte) => "abcdefghjkmnpqrstuvwxyz23456789"[byte % 31],
  ).join("");
  return `${base}-${tail}`;
}

// Someone outside the team being given campaigns.
export type OutsidePerson = { fullName: string; email: string };

export function parseOutsidePerson(
  raw: Partial<OutsidePerson>,
): { ok: true; value: OutsidePerson } | { ok: false; message: string } {
  const fullName = line(raw.fullName, 120);
  const email = line(raw.email, 254).toLowerCase();
  if (fullName.length < 2) return { ok: false, message: "Add their name." };
  if (!EMAIL.test(email)) return { ok: false, message: "Add their email." };
  return { ok: true, value: { fullName, email } };
}

// "Lahore · Full-time": the parts that are filled in, in one line.
export function metaLine(parts: string[]) {
  return parts.filter(Boolean).join(" · ");
}

// Interviews.

export type GuideQuestion = { id: string; question: string; answer: string };
export type InterviewGuide = { process: string; questions: GuideQuestion[] };

export const GUIDE_MAX = 40;

export function parseGuide(
  raw: Partial<InterviewGuide>,
): { ok: true; value: InterviewGuide } | { ok: false; message: string } {
  const process = block(raw.process, 4000);
  const list = Array.isArray(raw.questions) ? raw.questions : [];
  const questions: GuideQuestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const question = line(item.question, 500);
    const answer = block(item.answer, 2000);
    if (!question && !answer) continue;
    if (!question)
      return {
        ok: false,
        message: "Every expected answer needs its question.",
      };
    const id =
      typeof item.id === "string" && /^[a-z0-9-]{1,40}$/.test(item.id)
        ? item.id
        : crypto.randomUUID();
    questions.push({ id, question, answer });
  }
  if (questions.length > GUIDE_MAX)
    return { ok: false, message: `Keep it to ${GUIDE_MAX} questions.` };
  return { ok: true, value: { process, questions } };
}

export const VERDICTS = [
  { value: "hire", label: "Hire" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "No" },
] as const;

export type Verdict = (typeof VERDICTS)[number]["value"];

export const isVerdict = (value: unknown): value is Verdict =>
  VERDICTS.some((item) => item.value === value);

// A note and a score against one guide question, with the question kept as
// it was asked.
export type InterviewAnswer = {
  question: string;
  note: string;
  score: number | null;
};

// 1 to 10, or null when it was left out.
export function answerScore(value: unknown) {
  const score = Number(value);
  return Number.isInteger(score) && score >= 1 && score <= 10 ? score : null;
}

export type InterviewInput = {
  heldOn: string;
  score: number;
  verdict: Verdict | null;
  notes: string;
  videoLink: string;
  transcript: string;
  answers: InterviewAnswer[];
};

export function parseInterview(
  raw: Partial<InterviewInput>,
): { ok: true; value: InterviewInput } | { ok: false; message: string } {
  const asked = typeof raw.heldOn === "string" ? raw.heldOn : "";
  const heldOn =
    DATE.test(asked) && !Number.isNaN(Date.parse(asked))
      ? asked
      : new Date().toISOString().slice(0, 10);
  // The only thing that has to be there.
  const score = Number(raw.score);
  if (!Number.isInteger(score) || score < 1 || score > 10)
    return { ok: false, message: "Give an overall score first." };

  const typedLink = line(raw.videoLink, 1000);
  let videoLink = typedLink;
  if (videoLink && !/^https?:\/\//i.test(videoLink))
    videoLink = `https://${videoLink}`;
  if (videoLink) {
    try {
      const url = new URL(videoLink);
      if (!url.hostname.includes(".") || url.username || url.password)
        throw new Error("bad");
    } catch {
      videoLink = "";
    }
  }

  const answers: InterviewAnswer[] = (
    Array.isArray(raw.answers) ? raw.answers : []
  )
    .slice(0, GUIDE_MAX)
    .map((item) => ({
      question: line(item?.question, 500),
      note: block(item?.note, 2000),
      score: answerScore(item?.score),
    }))
    .filter((item) => item.question && (item.note || item.score));

  return {
    ok: true,
    value: {
      heldOn,
      score,
      verdict: isVerdict(raw.verdict) ? raw.verdict : null,
      // Something that is not a link is kept with the notes, not refused.
      notes: block(
        typedLink && !videoLink
          ? `${raw.notes ?? ""}\nRecording: ${typedLink}`
          : raw.notes,
        10000,
      ),
      videoLink,
      transcript: block(raw.transcript, 200000),
      answers,
    },
  };
}

// Interview hours: each interviewer's own, on each campaign. Candidates book
// inside them, one interview after the other.

export const INTERVIEW_LENGTHS = [15, 30, 45, 60] as const;
export const WEEKDAYS = [
  { value: "1", label: "Mon" },
  { value: "2", label: "Tue" },
  { value: "3", label: "Wed" },
  { value: "4", label: "Thu" },
  { value: "5", label: "Fri" },
  { value: "6", label: "Sat" },
  { value: "0", label: "Sun" },
] as const;

// The day of the week (0 is Sunday) and its times: {"1": [["14:00", "18:00"]]}.
export type WeekHours = Record<string, [from: string, to: string][]>;
export type HoursInput = { minutes: number; hours: WeekHours };

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const WINDOWS_A_DAY = 6;

const minutesOf = (clock: string) =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

export const dayName = (day: string) =>
  [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ][Number(day)] ?? "";

export function parseHours(
  raw: Partial<HoursInput>,
): { ok: true; value: HoursInput } | { ok: false; message: string } {
  const minutes = Number(raw.minutes);
  if (!INTERVIEW_LENGTHS.includes(minutes as 30))
    return { ok: false, message: "Pick how long one interview is." };
  const hours: WeekHours = {};
  for (const { value: day } of WEEKDAYS) {
    const given = raw.hours?.[day];
    if (!Array.isArray(given) || !given.length) continue;
    const windows = given
      .slice(0, WINDOWS_A_DAY)
      .map(([from, to]): [string, string] => [String(from), String(to)])
      .sort((a, b) => a[0].localeCompare(b[0]));
    let last = "";
    for (const [from, to] of windows) {
      const name = dayName(day);
      if (!CLOCK.test(from) || !CLOCK.test(to))
        return { ok: false, message: `Pick both times on ${name}.` };
      if (to <= from)
        return { ok: false, message: `${name} ends before it starts.` };
      if (minutesOf(to) - minutesOf(from) < minutes)
        return {
          ok: false,
          message: `${name} is shorter than one ${minutes} minute interview.`,
        };
      if (from < last)
        return { ok: false, message: `The times on ${name} overlap.` };
      last = to;
    }
    hours[day] = windows;
  }
  return { ok: true, value: { minutes, hours } };
}

// "14:00" as "2:00 PM".
export function clockText(clock: string) {
  const hour = Number(clock.slice(0, 2));
  return `${hour % 12 || 12}:${clock.slice(3)} ${hour % 24 >= 12 ? "PM" : "AM"}`;
}

// "Mon 2:00 PM to 6:00 PM, Wed 10:00 AM to 1:00 PM". Days with the same
// times share them: "Mon, Tue 2:00 PM to 6:00 PM".
export function hoursText(hours: WeekHours) {
  const groups = new Map<string, string[]>();
  for (const { value, label } of WEEKDAYS) {
    const times = (hours[value] ?? [])
      .map(([from, to]) => `${clockText(from)} to ${clockText(to)}`)
      .join(" and ");
    if (times) groups.set(times, [...(groups.get(times) ?? []), label]);
  }
  return [...groups]
    .map(([times, days]) => `${days.join(", ")} ${times}`)
    .join("; ");
}

// Interview invites: who, with which interviewer, and the last day to pick.

export const INVITE_DAYS = 14;
export const INVITE_DAYS_MAX = 60;

export type InviteInput = {
  campaignId: string;
  applicationIds: string[];
  interviewerId: string;
  toDate: string;
  timezone: string;
};

export function parseInvite(
  raw: InviteInput,
  today: string,
): { ok: true; value: InviteInput } | { ok: false; error: string } {
  const applicationIds = [...new Set(raw.applicationIds ?? [])].slice(0, 200);
  if (!applicationIds.length)
    return { ok: false, error: "Pick who to invite." };
  if (!raw.interviewerId) return { ok: false, error: "Pick the interviewer." };
  if (!DATE.test(raw.toDate ?? ""))
    return { ok: false, error: "Pick the last day they can book." };
  const days =
    (Date.parse(`${raw.toDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
    86_400_000;
  if (!(days >= 0))
    return { ok: false, error: "The last day cannot be in the past." };
  if (days > INVITE_DAYS_MAX)
    return { ok: false, error: `Keep it within ${INVITE_DAYS_MAX} days.` };
  return {
    ok: true,
    value: {
      campaignId: raw.campaignId,
      applicationIds,
      interviewerId: raw.interviewerId,
      toDate: raw.toDate,
      timezone: raw.timezone || "Asia/Karachi",
    },
  };
}

// The emails a candidate gets. The words in brackets are filled in for each
// person, and a campaign can have its own wording.

export type EmailText = { subject: string; heading: string; body: string };

const BOOKED_WORDS = [
  "first name",
  "role",
  "interviewer",
  "when",
  "day",
  "time",
  "meet link",
  "change link",
  "sender",
];

export const EMAILS = {
  invite: {
    label: "Invite to an interview",
    words: ["first name", "role", "interviewer", "length", "link", "sender"],
    subject: "You are shortlisted: interview for [role]",
    heading: "You are shortlisted",
    body: `Hi [first name],

Thank you for applying for [role] at Gamma Developers. You have been shortlisted, and we would like to meet you.

Pick a time for your [length] video call with [interviewer]:
[link]

Times go to whoever picks first, so choose yours soon. You then get a calendar invite with the Google Meet link.

[sender]
Gamma Developers`,
  },
  booked: {
    label: "Interview booked",
    words: BOOKED_WORDS,
    subject: "Your interview is booked: [day], [time]",
    heading: "Your interview is booked",
    body: `Hi [first name],

Your interview for [role] is booked:

When: [when]
With: [interviewer]
Google Meet: [meet link]

Need a different time? Pick another time or cancel: [change link]

[sender]
Gamma Developers`,
  },
  moved: {
    label: "Interview moved",
    words: BOOKED_WORDS,
    subject: "Your interview has moved: [day], [time]",
    heading: "Your interview has a new time",
    body: `Hi [first name],

Your interview for [role] is now:

When: [when]
With: [interviewer]
Google Meet: [meet link]

Need a different time? Pick another time or cancel: [change link]

[sender]
Gamma Developers`,
  },
  reminder: {
    label: "Reminder on the day",
    words: BOOKED_WORDS,
    subject: "Reminder: your interview today at [time]",
    heading: "Your interview is today",
    body: `Hi [first name],

A reminder of your interview for [role] with [interviewer]:

When: [when]
Google Meet: [meet link]

Something came up? Pick another time or cancel: [change link]

[sender]
Gamma Developers`,
  },
  cancelled: {
    label: "Interview cancelled",
    words: ["first name", "role", "interviewer", "when", "sender"],
    subject: "Your interview for [role] is cancelled",
    heading: "Your interview is cancelled",
    body: `Hi [first name],

We have had to cancel your interview for [role] on [when]. We will be in touch.

[sender]
Gamma Developers`,
  },
  withdrawn: {
    label: "Invite cancelled",
    words: ["first name", "role", "interviewer", "sender"],
    subject: "Your interview for [role] is cancelled",
    heading: "Your interview invite is closed",
    body: `Hi [first name],

The interview invite for [role] is no longer open. We will be in touch.

[sender]
Gamma Developers`,
  },
} satisfies Record<string, EmailText & { label: string; words: string[] }>;

export type EmailKind = keyof typeof EMAILS;
export type EmailTexts = Record<EmailKind, EmailText>;
export const EMAIL_KINDS = Object.keys(EMAILS) as EmailKind[];

export const NO_SENDER = "The hiring team";

export const fillWords = (text: string, words: Record<string, string>) =>
  text.replace(
    /\[([a-z ]+)\]/gi,
    (found, word: string) => words[word.toLowerCase().trim()] ?? found,
  );

// The campaign's own wording, and the app's words where it has none.
export function emailTexts(saved: unknown): EmailTexts {
  const own = (saved ?? {}) as Partial<Record<EmailKind, Partial<EmailText>>>;
  return Object.fromEntries(
    EMAIL_KINDS.map((kind) => [
      kind,
      {
        subject: own[kind]?.subject || EMAILS[kind].subject,
        heading: own[kind]?.heading || EMAILS[kind].heading,
        body: own[kind]?.body || EMAILS[kind].body,
      },
    ]),
  ) as EmailTexts;
}

// Only the emails whose wording was changed are kept.
export function parseEmails(raw: {
  from?: string;
  texts?: Partial<EmailTexts>;
}):
  | { ok: true; value: { from: string; texts: Partial<EmailTexts> } }
  | { ok: false; kind: EmailKind; message: string } {
  const texts: Partial<EmailTexts> = {};
  for (const kind of EMAIL_KINDS) {
    const original = EMAILS[kind];
    const words: string[] = original.words;
    const subject = line(raw.texts?.[kind]?.subject, 200);
    const heading = line(raw.texts?.[kind]?.heading, 120);
    const body = block(raw.texts?.[kind]?.body, 5000);
    const fail = (message: string) => ({ ok: false as const, kind, message });
    if (!subject) return fail("Add a subject.");
    if (!heading) return fail("Add a heading.");
    if (!body) return fail("Write the email.");
    if (kind === "invite" && !/\[link\]/i.test(body))
      return fail("Keep [link] in the email. It is how they pick a time.");
    for (const [found, word] of `${subject}\n${heading}\n${body}`.matchAll(
      /\[([^\]\n]{1,40})\]/g,
    ))
      if (!words.includes(word.toLowerCase().trim()))
        return fail(
          `${found} cannot be filled in. Use ${words.map((item) => `[${item}]`).join(", ")}.`,
        );
    if (
      subject !== original.subject ||
      heading !== original.heading ||
      body !== original.body
    )
      texts[kind] = { subject, heading, body };
  }
  return {
    ok: true,
    value: { from: line(raw.from, 80).replace(/["<>]/g, ""), texts },
  };
}
