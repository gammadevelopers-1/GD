import { isUuid } from "@/lib/projects/validation";
import {
  isTaskStatus,
  parseWeekKey,
  weekRange,
  type TaskStatus,
} from "@/lib/work/tasks";

export type TaskParams = Record<string, string | string[] | undefined>;

type Range = { from: string; to: string } | null;

function one(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function day(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

function readRange(params: TaskParams, usual: Range): Range {
  if (one(params.dates) === "all" || one(params.week) === "all") return null;
  const from = day(one(params.from));
  const to = day(one(params.to)) ?? from;
  if (from && to) return from <= to ? { from, to } : { from: to, to: from };
  const week = one(params.week);
  if (week && parseWeekKey(week)) return weekRange(week);
  return usual;
}

export function readTaskFilters(params: TaskParams, usual: Range) {
  const id = (value: string) => (isUuid(value) ? value : "");
  const status = one(params.status);
  return {
    range: readRange(params, usual),
    person: id(one(params.person)),
    project: id(one(params.project)),
    status: (isTaskStatus(status) ? status : "") as TaskStatus | "",
    q: one(params.q).slice(0, 100),
  };
}
