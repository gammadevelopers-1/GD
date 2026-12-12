export type QuestionKind =
  | "short_text"
  | "long_text"
  | "email"
  | "phone"
  | "number"
  | "url"
  | "dropdown"
  | "single_choice"
  | "multi_choice"
  | "yes_no";

export type CoreField = "name" | "email";

export type BookingQuestion = {
  id: string;
  kind: QuestionKind;
  label: string;
  hint: string;
  placeholder: string;
  options: string[];
  required: boolean;
  visible: boolean;
  core: CoreField | null;
};

export type AnswerValue = string | string[];
export type AnswerDraft = Record<string, AnswerValue>;

export type MeetingAnswer = {
  id: string;
  label: string;
  kind: QuestionKind;
  value: string;
};

export const QUESTION_KINDS: QuestionKind[] = [
  "short_text",
  "long_text",
  "email",
  "phone",
  "number",
  "url",
  "dropdown",
  "single_choice",
  "multi_choice",
  "yes_no",
];

export const QUESTION_KIND_LABEL: Record<QuestionKind, string> = {
  short_text: "Short answer",
  long_text: "Long answer",
  email: "Email",
  phone: "Phone number",
  number: "Number",
  url: "Website link",
  dropdown: "Dropdown",
  single_choice: "Pick one",
  multi_choice: "Pick many",
  yes_no: "Yes or no",
};

export const QUESTION_LIMITS = {
  count: 30,
  label: 200,
  hint: 300,
  placeholder: 120,
  option: 120,
  options: 20,
} as const;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const MAX_LENGTH: Record<QuestionKind, number> = {
  short_text: 200,
  long_text: 4000,
  email: 254,
  phone: 40,
  number: 40,
  url: 500,
  dropdown: 120,
  single_choice: 120,
  multi_choice: 2400,
  yes_no: 3,
};

export function hasOptions(kind: QuestionKind) {
  return (
    kind === "dropdown" || kind === "single_choice" || kind === "multi_choice"
  );
}

export function choicesOf(question: BookingQuestion) {
  return question.kind === "yes_no" ? ["Yes", "No"] : question.options;
}

export function isEmail(value: string) {
  return value.length <= 254 && EMAIL.test(value);
}

function asUrl(value: string) {
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    );
    return url.hostname.includes(".") ? url.toString() : null;
  } catch {
    return null;
  }
}

function readAnswer(
  question: BookingQuestion,
  raw: unknown,
): { value: string } | { error: string } {
  if (question.kind === "multi_choice") {
    const picked = (Array.isArray(raw) ? raw : []).filter(
      (item): item is string => typeof item === "string",
    );
    const known = question.options.filter((option) => picked.includes(option));
    if (known.length !== new Set(picked).size)
      return { error: "Pick from the options shown." };
    if (question.required && !known.length)
      return { error: "Pick at least one." };
    return { value: known.join(", ") };
  }

  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value)
    return question.required
      ? { error: "Please answer this one." }
      : { value: "" };
  if (value.length > MAX_LENGTH[question.kind])
    return { error: "That answer is too long." };

  switch (question.kind) {
    case "email":
      return isEmail(value)
        ? { value: value.toLowerCase() }
        : { error: "That email address does not look right." };
    case "phone":
      return /^[+\d][\d\s().-]{5,}$/.test(value)
        ? { value }
        : { error: "That phone number does not look right." };
    case "number":
      return Number.isFinite(Number(value.replace(/,/g, "")))
        ? { value }
        : { error: "Please use numbers only." };
    case "url": {
      const url = asUrl(value);
      return url ? { value: url } : { error: "That link does not look right." };
    }
    case "dropdown":
    case "single_choice":
    case "yes_no":
      return choicesOf(question).includes(value)
        ? { value }
        : { error: "Pick from the options shown." };
    default:
      return { value };
  }
}

export type AnswerParse =
  | { ok: true; name: string; email: string; answers: MeetingAnswer[] }
  | { ok: false; errors: Record<string, string> };

export function parseAnswers(
  questions: BookingQuestion[],
  draft: unknown,
): AnswerParse {
  const source = (draft && typeof draft === "object" ? draft : {}) as Record<
    string,
    unknown
  >;
  const errors: Record<string, string> = {};
  const answers: MeetingAnswer[] = [];
  let name = "";
  let email = "";

  for (const question of questions) {
    if (!question.visible) continue;
    const result = readAnswer(question, source[question.id]);
    if ("error" in result) {
      errors[question.id] = result.error;
      continue;
    }
    if (question.core === "name") name = result.value.slice(0, 120);
    else if (question.core === "email") email = result.value;
    else if (result.value)
      answers.push({
        id: question.id,
        label: question.label,
        kind: question.kind,
        value: result.value,
      });
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, name, email, answers };
}
