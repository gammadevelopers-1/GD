import "server-only";

import type { Viewer } from "@/data/auth";
import { getCalendarWeek, getToday } from "@/data/sales";
import { getTeamDirectory } from "@/data/team";
import { getProjectCounts, getTasks, getWorkPeople } from "@/data/work";
import type { Call } from "@/lib/sales/types";
import { canSee } from "@/lib/team/tabs";
import type { WorkPerson, WorkTask } from "@/lib/work/tasks";
import { todayDay } from "@/lib/work/tasks";

const WEEK = 7 * 24 * 60 * 60 * 1000;

export type Overview = {
  now: number;
  work: {
    mine: WorkTask[];
    everyone: WorkTask[];
    people: WorkPerson[];
    projects: Awaited<ReturnType<typeof getProjectCounts>>;
  } | null;
  meetings: Call[] | null;
  sales: { messages: number; followUps: number; toAnswer: number } | null;
  team: { active: number; waiting: number } | null;
};

async function getWork(viewer: Viewer): Promise<Overview["work"]> {
  if (!canSee(viewer, "projects")) return null;
  const [people, tasks, projects] = await Promise.all([
    getWorkPeople(),
    getTasks({
      range: null,
      personId: null,
      projectId: null,
      status: null,
      search: "",
    }),
    getProjectCounts(),
  ]);
  const me = new Set(
    people.filter((item) => item.profileId === viewer.id).map(({ id }) => id),
  );
  const everyone = tasks.filter((task) => task.status !== "done");
  return {
    everyone,
    people,
    mine: everyone.filter((task) => task.personId && me.has(task.personId)),
    projects: projects
      .filter((project) => project.open)
      .sort((a, b) => b.open - a.open),
  };
}

async function getSales(viewer: Viewer, now: number) {
  const sees = {
    today: canSee(viewer, "sales_today"),
    calendar: canSee(viewer, "sales_calendar"),
  };
  const [today, week] = await Promise.all([
    sees.today ? getToday(viewer.role !== "owner").catch(() => null) : null,
    sees.calendar
      ? getCalendarWeek(
          new Date(now).toISOString(),
          new Date(now + WEEK).toISOString(),
        ).catch(() => null)
      : null,
  ]);
  const booked = week?.meetings ?? today?.meetings;
  const day = todayDay();
  return {
    meetings:
      booked
        ?.filter(
          (call) =>
            call.status === "booked" && new Date(call.endsAt).getTime() > now,
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)) ?? null,
    sales: today
      ? {
          messages: today.messagesTotal,
          followUps: today.steps.filter(
            (step) => step.dueOn && step.dueOn <= day,
          ).length,
          toAnswer: today.notesDue.length,
        }
      : null,
  };
}

export async function getOverview(viewer: Viewer): Promise<Overview> {
  const now = Date.now();
  const [work, sales, members] = await Promise.all([
    getWork(viewer),
    getSales(viewer, now),
    viewer.role === "owner" ? getTeamDirectory(viewer) : null,
  ]);
  const active = members?.filter((member) => member.state !== "archived");
  return {
    now,
    work,
    ...sales,
    team: active
      ? {
          active: active.length,
          waiting: active.filter((member) => member.state === "invited").length,
        }
      : null,
  };
}
