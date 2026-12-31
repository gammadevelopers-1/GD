// Shared by the careers page (in the browser), the apply route and the Hiring
// tab, so a person sees the same message the server would send back.

export const CV_MAX = 4 * 1024 * 1024;
export const CV_MAX_LABEL = "4 MB";
export const CV_ACCEPT =
  ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type CvType = "pdf" | "doc" | "docx";

export const CV_MIME: Record<CvType, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function cvTypeOf(name: string): CvType | null {
  const ext = name.toLowerCase().split(".").pop();
  return ext === "pdf" || ext === "doc" || ext === "docx" ? ext : null;
}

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
  const link = cleanLink(line(raw.link, 300));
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
  if (link === null)
    return {
      ok: false,
      error: "That link does not look right. Paste the full address.",
      field: "link",
    };

  return { ok: true, value: { fullName, email, phone, city, link, note } };
}

// When a campaign asks its own question, the answer is required.
export function checkAnswer(question: string, note: string) {
  if (!question) return null;
  return note.trim().length < 10
    ? "Answer the question before you send."
    : null;
}

export function checkCvFile(file: { name: string; size: number }) {
  if (!file.size) return "Attach your CV.";
  if (!cvTypeOf(file.name)) return "Send your CV as a PDF or Word file.";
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
