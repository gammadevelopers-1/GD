import { isoWeekday } from "@/lib/attendance/days";
import type { TaskStatus } from "@/lib/work/tasks";

export type TaskMove = { from: TaskStatus | null; to: TaskStatus; at: string };

export type WorkHours = {
  // "10:00", Pakistan time.
  starts: string;
  ends: string;
  workDays: number[];
  daysOff: Set<string>;
};

export type TaskTimes = {
  // Hours in To do before the work started.
  waited: number | null;
  // Hours of work before each review. null when the start is not known.
  reviews: (number | null)[];
  // All hours In progress.
  took: number | null;
  working: boolean;
  score: number | null;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Pakistan is always five hours ahead, with no summer time.
const ZONE = 5 * HOUR;
// Late work that runs past midnight counts as it happened.
const ONE_SITTING = 6 * HOUR;
const A_SLIP = 1 / 60;
export const REVIEW_COST = 10;

const dayOf = (local: number) => new Date(local).toISOString().slice(0, 10);
const clock = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours * 60 + minutes) * 60_000;
};

// Hours between two moments. Over more than one day only working hours count.
export function workedHours(from: string, to: string, hours: WorkHours) {
  const start = Date.parse(from) + ZONE;
  const end = Date.parse(to) + ZONE;
  if (end <= start) return 0;
  if (dayOf(start) === dayOf(end) || end - start <= ONE_SITTING)
    return (end - start) / HOUR;

  let total = 0;
  for (let day = start - (start % DAY); day <= end; day += DAY) {
    const name = dayOf(day);
    if (!hours.workDays.includes(isoWeekday(name)) || hours.daysOff.has(name))
      continue;
    const opens = Math.max(start, day + clock(hours.starts));
    // On the last day the work counts up to the moment it was handed in.
    const closes = end < day + DAY ? end : day + clock(hours.ends);
    total += Math.max(0, closes - opens);
  }
  return total / HOUR;
}

export function scoreOf(given: number, took: number, reviews: number) {
  const time = took <= given ? 100 : (given / took) * 100;
  return Math.max(0, Math.round(time - Math.max(0, reviews - 1) * REVIEW_COST));
}

export function taskTimes(
  moves: TaskMove[],
  {
    status,
    given,
    hours,
    now,
  }: {
    status: TaskStatus;
    given: number | null;
    hours: WorkHours;
    now: string;
  },
): TaskTimes {
  // Work done before the first move we know about cannot be counted.
  const known = moves.length > 0 && moves[0].from === null;
  let waited: number | null = null;
  let started: string | null = null;
  let since: string | null = null;
  let round = 0;
  let total = 0;
  let sure = known;
  const reviews: (number | null)[] =
    moves[0]?.from === "in_review" ? [null] : [];

  for (const [index, move] of moves.entries()) {
    if (since) {
      const spent = workedHours(since, move.at, hours);
      round += spent;
      total += spent;
      since = null;
    }
    if (move.to === "in_progress") {
      since = move.at;
      if (!started && known && moves[0].to === "todo")
        waited = workedHours(moves[0].at, move.at, hours);
      started ??= move.at;
      if (index > 0 && reviews.length) sure = true;
    } else if (move.to === "in_review") {
      // Sent back and handed in again at once is a slip, not a new review.
      if (reviews.length && round < A_SLIP) continue;
      reviews.push(started && sure ? round : null);
      round = 0;
    }
  }
  if (since) total += workedHours(since, now, hours);

  const took = known && started ? total : null;
  const handedIn = status === "in_review" || status === "done";
  return {
    waited,
    reviews,
    took,
    working: since !== null,
    score:
      handedIn && given && took !== null
        ? scoreOf(given, took, reviews.length)
        : null,
  };
}

const mean = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;

export type ReportTask = TaskTimes & {
  given: number | null;
  status: TaskStatus;
};

export function summary(tasks: ReportTask[]) {
  const handedIn = tasks.filter((task) => task.reviews.length);
  const counted = tasks.filter((task) => task.score !== null);
  const known = <T>(values: (T | null)[]) =>
    values.filter((value): value is T => value !== null);
  return {
    tasks: tasks.length,
    done: tasks.filter((task) => task.status === "done").length,
    waited: mean(known(tasks.map((task) => task.waited))),
    firstReview: mean(known(handedIn.map((task) => task.reviews[0]))),
    reviews: mean(handedIn.map((task) => task.reviews.length)),
    // Only tasks with a score, so the two numbers can be compared.
    given: counted.reduce((sum, task) => sum + (task.given ?? 0), 0),
    took: counted.reduce((sum, task) => sum + (task.took ?? 0), 0),
    counted: counted.length,
    score:
      counted.length === 0
        ? null
        : Math.round(mean(known(counted.map((task) => task.score))) ?? 0),
  };
}

// "3h 20m"
export function hoursLabel(hours: number) {
  const minutes = Math.round(hours * 60);
  if (minutes < 1) return "0m";
  const whole = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [whole ? `${whole}h` : "", rest ? `${rest}m` : ""]
    .filter(Boolean)
    .join(" ");
}

export const reviewsLabel = (count: number) =>
  count.toLocaleString("en", { maximumFractionDigits: 1 });
