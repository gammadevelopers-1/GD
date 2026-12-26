import { weekKey, type TaskStatus } from "@/lib/work/tasks";

export type ProjectClient = {
  id: string;
  name: string;
  email: string;
  passwordSet: boolean;
  invitedAt: string | null;
  lastSeenAt: string | null;
};

export type ClientTask = {
  id: string;
  title: string;
  status: TaskStatus;
  date: string;
};

export type ClientProject = {
  id: string;
  name: string;
  logo: string | null;
  logoDark: string | null;
};

export type ClientWork = {
  projects: ClientProject[];
  project: ClientProject | null;
  channelId: string | null;
  // Messages from the team this client has not opened yet.
  unread: number;
  tasks: ClientTask[];
};

const ORDER: TaskStatus[] = ["in_progress", "in_review", "todo", "done"];
const STILL_ON: TaskStatus[] = ["in_progress", "in_review", "blocked"];

// One week of a project. Older work that is still going on belongs to this week too.
export function clientWeek(tasks: ClientTask[], week: string, today: string) {
  const now = weekKey(today);
  const inWeek = tasks.filter((task) => {
    const own = weekKey(task.date);
    return (
      own === week ||
      (week === now && own < now && STILL_ON.includes(task.status))
    );
  });
  return {
    total: inWeek.length,
    done: inWeek.filter((task) => task.status === "done").length,
    blocked: inWeek.filter((task) => task.status === "blocked"),
    groups: ORDER.map((status) => ({
      status,
      tasks: inWeek.filter((task) => task.status === status),
    })).filter((group) => group.tasks.length),
  };
}

// The first and last week the client can look at.
export function clientWeeks(tasks: ClientTask[], today: string) {
  const weeks = [weekKey(today), ...tasks.map((task) => weekKey(task.date))];
  weeks.sort();
  return { first: weeks[0], last: weeks[weeks.length - 1] };
}
