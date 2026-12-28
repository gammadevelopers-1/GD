import type { Tone } from "@/lib/admin-ui";

export const TASK_STATUSES = [
  "todo",
  "in_progress",
  "in_review",
  "done",
  "blocked",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
  blocked: "Blocked",
};

export const TASK_STATUS_TONE: Record<TaskStatus, Tone> = {
  todo: "muted",
  in_progress: "info",
  in_review: "warning",
  done: "ok",
  blocked: "danger",
};

export function isTaskStatus(value: unknown): value is TaskStatus {
  return TASK_STATUSES.includes(value as TaskStatus);
}

export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export function isTaskPriority(value: unknown): value is TaskPriority {
  return TASK_PRIORITIES.includes(value as TaskPriority);
}

export const MAX_HOURS = 1000;

// null when empty, undefined when it is not a number of hours.
export function readHours(value: unknown): number | null | undefined {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const hours = Math.round(Number(text.replace(",", ".")) * 100) / 100;
  return hours > 0 && hours <= MAX_HOURS ? hours : undefined;
}

export type WorkPerson = {
  id: string;
  name: string;
  profileId: string | null;
  photo?: string | null;
};
// logo: the picture's public address, or null for the first letter.
// logoDark: the one for dark mode; without it dark mode shows logo.
// code: starts the IDs of its tasks, like DT in DT-12.
export type WorkProject = {
  id: string;
  name: string;
  code?: string;
  logo?: string | null;
  logoDark?: string | null;
};

// Stands for "no project" where a project id is expected.
export const NO_PROJECT = "none";

export type WorkTask = {
  id: string;
  // number is in its link, code is what people read.
  number: number;
  code: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  projectLogo: string | null;
  projectLogoDark: string | null;
  personId: string | null;
  personName: string | null;
  managerId: string | null;
  managerName: string | null;
  date: string;
  status: TaskStatus;
  priority: TaskPriority;
  expectedHours: number | null;
  description: string;
  videoUrl: string | null;
  links: string;
  // A title someone gave a link, by link: the video link and the others.
  linkTitles: Record<string, string>;
  createdBy: string | null;
  updatedAt: string;
};

export type { ChatMessage as TaskMessage } from "@/lib/chat/messages";

export type Account = { id: string; name: string };

// T is for tasks without a project.
export const NO_PROJECT_CODE = "T";
export const PROJECT_CODE_MAX = 6;

export const cleanProjectCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, PROJECT_CODE_MAX);

export const isProjectCode = (code: string) =>
  /^[A-Z][A-Z0-9]{0,5}$/.test(code) && code !== NO_PROJECT_CODE;

// "DT-12", "dt12" and "T-12".
export function readTaskCode(text: string) {
  const match =
    /^\s*([a-z][a-z0-9]{0,5})\s*-\s*(\d{1,9})\s*$/i.exec(text) ??
    /^\s*([a-z]{1,6})(\d{1,9})\s*$/i.exec(text);
  return match
    ? { code: match[1].toUpperCase(), number: Number(match[2]) }
    : null;
}

// ISO weeks: Monday to Sunday, week 1 holds the year's first Thursday.
// Dates are plain "YYYY-MM-DD" strings and are handled in UTC so the week
// never shifts with the viewer's time zone.

function parseDay(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function isoWeek(day: string) {
  const date = parseDay(day);
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const year = date.getUTCFullYear();
  const firstDay = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil(
    ((date.getTime() - firstDay.getTime()) / 86400000 + 1) / 7,
  );
  return { year, week };
}

export function weekKey(day: string) {
  const { year, week } = isoWeek(day);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function weekLabel(day: string) {
  const { year, week } = isoWeek(day);
  return `W${week} · ${year}`;
}

export function parseWeekKey(key: string) {
  const match = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) return null;
  return { year, week };
}

// Monday and Sunday of an ISO week, as "YYYY-MM-DD".
export function weekRange(key: string) {
  const parsed = parseWeekKey(key);
  if (!parsed) return null;
  const jan4 = new Date(Date.UTC(parsed.year, 0, 4));
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1));
  monday.setUTCDate(monday.getUTCDate() + (parsed.week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { from: formatDay(monday), to: formatDay(sunday) };
}

export function todayDay() {
  // The team works on Pakistan time, so "today" and "this week" follow it.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// This week, a few weeks ahead and about half a year back, newest first.
export function weekOptions(today = todayDay()) {
  const start = parseDay(today);
  start.setUTCDate(start.getUTCDate() + 4 * 7);
  const seen = new Set<string>();
  const options: { key: string; label: string; from: string }[] = [];
  for (let i = 0; i < 31; i += 1) {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() - i * 7);
    const key = weekKey(formatDay(day));
    if (seen.has(key)) continue;
    seen.add(key);
    const range = weekRange(key)!;
    options.push({ key, label: weekLabel(range.from), from: range.from });
  }
  return options;
}

const WEEKDAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" ");
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

// "Mon 28 Dec"
export function dayLabel(day: string) {
  const date = parseDay(day);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export function shortRange(key: string) {
  const range = weekRange(key);
  if (!range) return "";
  return `${dayLabel(range.from)} – ${dayLabel(range.to)}`;
}

export function linkList(links: string) {
  return links
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function safeHref(value: string) {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(trimmed)) return `https://${trimmed}`;
  return null;
}

export const TASK_MESSAGES_PAGE = 300;
