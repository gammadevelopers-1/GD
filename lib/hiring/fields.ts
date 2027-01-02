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

export type ApplyField = keyof ApplyInput | "cv";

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

// When a campaign asks its own question, an answer is required (any length).
export function checkAnswer(question: string, note: string) {
  if (!question) return null;
  return note.trim() ? null : "Answer the question before you send.";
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
  question: string;
};

export function parseCampaign(
  raw: Partial<CampaignInput>,
): { ok: true; value: CampaignInput } | { ok: false; message: string } {
  const title = line(raw.title, 120);
  const location = line(raw.location, 120);
  const workType = line(raw.workType, 60);
  const about = block(raw.about, 8000);
  const question = line(raw.question, 500);
  if (title.length < 2) return { ok: false, message: "Add the role's title." };
  return { ok: true, value: { title, location, workType, about, question } };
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

// A note against one guide question, with the question kept as it was asked.
export type InterviewAnswer = { question: string; note: string };

export type InterviewInput = {
  heldOn: string;
  score: number;
  verdict: Verdict;
  notes: string;
  videoLink: string;
  transcript: string;
  answers: InterviewAnswer[];
};

export function parseInterview(
  raw: Partial<InterviewInput>,
): { ok: true; value: InterviewInput } | { ok: false; message: string } {
  const heldOn = typeof raw.heldOn === "string" ? raw.heldOn : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(heldOn) || Number.isNaN(Date.parse(heldOn)))
    return { ok: false, message: "Pick the day of the interview." };
  const score = Number(raw.score);
  if (!Number.isInteger(score) || score < 1 || score > 10)
    return { ok: false, message: "Give a score from 1 to 10." };
  if (!isVerdict(raw.verdict))
    return { ok: false, message: "Pick Hire, Maybe or No." };

  let videoLink = line(raw.videoLink, 1000);
  if (videoLink && !/^https?:\/\//i.test(videoLink))
    videoLink = `https://${videoLink}`;
  if (videoLink) {
    try {
      const url = new URL(videoLink);
      if (!url.hostname.includes(".") || url.username || url.password)
        throw new Error("bad");
    } catch {
      return { ok: false, message: "That video link does not look right." };
    }
  }

  const answers: InterviewAnswer[] = (
    Array.isArray(raw.answers) ? raw.answers : []
  )
    .slice(0, GUIDE_MAX)
    .map((item) => ({
      question: line(item?.question, 500),
      note: block(item?.note, 2000),
    }))
    .filter((item) => item.question && item.note);

  return {
    ok: true,
    value: {
      heldOn,
      score,
      verdict: raw.verdict,
      notes: block(raw.notes, 10000),
      videoLink,
      transcript: block(raw.transcript, 200000),
      answers,
    },
  };
}

// Interview invites: who interviews, how long, and the days and hours the
// candidate may pick from (chosen each time an invite is sent).

export const INTERVIEW_LENGTHS = [15, 20, 30, 45, 60, 90] as const;
export const WEEKDAYS = [
  { value: "1", label: "Mon" },
  { value: "2", label: "Tue" },
  { value: "3", label: "Wed" },
  { value: "4", label: "Thu" },
  { value: "5", label: "Fri" },
  { value: "6", label: "Sat" },
  { value: "0", label: "Sun" },
] as const;
export const INVITE_SPAN_MAX = 31;

export type InviteInput = {
  campaignId: string;
  applicationIds: string[];
  interviewerId: string;
  durationMinutes: number;
  fromDate: string;
  toDate: string;
  weekdays: number[];
  dayFrom: string;
  dayTo: string;
  timezone: string;
  message: string;
};

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseInvite(
  raw: InviteInput,
  today: string,
): { ok: true; value: InviteInput } | { ok: false; error: string } {
  const applicationIds = [...new Set(raw.applicationIds ?? [])].slice(0, 200);
  const weekdays = [...new Set(raw.weekdays ?? [])]
    .map(Number)
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort();
  const durationMinutes = Number(raw.durationMinutes);
  if (!applicationIds.length)
    return { ok: false, error: "Pick who to invite." };
  if (!raw.interviewerId) return { ok: false, error: "Pick the interviewer." };
  if (!INTERVIEW_LENGTHS.includes(durationMinutes as 30))
    return { ok: false, error: "Pick how long the interview is." };
  if (!DATE.test(raw.fromDate ?? "") || !DATE.test(raw.toDate ?? ""))
    return { ok: false, error: "Pick the first and last day." };
  if (raw.fromDate < today)
    return { ok: false, error: "The first day cannot be in the past." };
  if (raw.toDate < raw.fromDate)
    return { ok: false, error: "The last day comes before the first day." };
  const span =
    (Date.parse(`${raw.toDate}T00:00:00Z`) -
      Date.parse(`${raw.fromDate}T00:00:00Z`)) /
    86_400_000;
  if (span > INVITE_SPAN_MAX)
    return {
      ok: false,
      error: `Keep it to ${INVITE_SPAN_MAX} days or fewer.`,
    };
  if (!weekdays.length) return { ok: false, error: "Pick at least one day." };
  if (!CLOCK.test(raw.dayFrom ?? "") || !CLOCK.test(raw.dayTo ?? ""))
    return { ok: false, error: "Pick the hours." };
  if (raw.dayTo <= raw.dayFrom)
    return { ok: false, error: "The hours end before they start." };
  const minutes = (clock: string) =>
    Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  if (minutes(raw.dayTo) - minutes(raw.dayFrom) < durationMinutes)
    return { ok: false, error: "The hours are shorter than one interview." };
  return {
    ok: true,
    value: {
      campaignId: raw.campaignId,
      applicationIds,
      interviewerId: raw.interviewerId,
      durationMinutes,
      fromDate: raw.fromDate,
      toDate: raw.toDate,
      weekdays,
      dayFrom: raw.dayFrom,
      dayTo: raw.dayTo,
      timezone: raw.timezone || "Asia/Karachi",
      message: String(raw.message ?? "").trim().slice(0, 2000),
    },
  };
}
