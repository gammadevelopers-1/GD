import "server-only";

import {
  createTask,
  sendTaskMessage,
  setTaskStatus,
  updateTask,
  type TaskInput,
} from "@/app/(admin)/tasks/actions";
import { getViewer } from "@/data/auth";
import {
  getTaskByCode,
  getTaskByNumber,
  getTaskExtraPeople,
  getFiles,
  getTaskMessages,
  getTasks,
  getWorkPeople,
  getWorkProjects,
} from "@/data/work";
import { describeLink, withNewLinks } from "@/lib/work/resources";
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  linkList,
  readTaskCode,
  safeHref,
  todayDay,
  weekKey,
  weekLabel,
  weekRange,
  type TaskStatus,
  type WorkPerson,
  type WorkProject,
  type WorkTask,
} from "@/lib/work/tasks";

// What Claude can do on the GD dashboard. Every tool runs as the person who
// connected, through the same data functions and server actions as the
// screens, so the same rules, update lines and alerts apply.

export class ToolError extends Error {}

type Args = Record<string, unknown>;
type Context = { origin: string };

export type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
  run: (args: Args, context: Context) => Promise<unknown>;
};

const STATUS_WORDS = TASK_STATUSES.map(
  (status) => `${status} (${TASK_STATUS_LABEL[status]})`,
).join(", ");

// ---- Reading what Claude sends ----

function text(args: Args, key: string, max = 200) {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ToolError(`${key} must be text.`);
  return value.trim().slice(0, max);
}

function taskId(args: Args) {
  const id = String(args.task ?? "").trim();
  if (!/^\d{1,9}$/.test(id) && !readTaskCode(id))
    throw new ToolError("Give the task ID, like DT-12.");
  return id;
}

function day(args: Args, key: string) {
  const value = text(args, key, 20);
  if (value === undefined) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))
    throw new ToolError(`${key} must be a date like ${todayDay()}.`);
  return value;
}

function status(args: Args) {
  const value = text(args, "status", 40);
  if (value === undefined) return undefined;
  const key = value.toLowerCase().replace(/[\s-]+/g, "_");
  const found = TASK_STATUSES.find(
    (item) =>
      item === key ||
      TASK_STATUS_LABEL[item].toLowerCase().replace(/\s+/g, "_") === key,
  );
  if (!found) throw new ToolError(`Status must be one of: ${STATUS_WORDS}.`);
  return found;
}

const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const NOBODY = new Set(["", "none", "nobody", "noone", "unassigned"]);

// A project or person by name: exact first, then the only one that fits.
function byName<T extends { name: string }>(
  list: T[],
  name: string,
  what: "person" | "project",
): T {
  const wanted = squash(name);
  const exact = list.filter((item) => squash(item.name) === wanted);
  if (exact.length === 1) return exact[0];
  const close = list.filter(
    (item) =>
      squash(item.name).startsWith(wanted) ||
      squash(item.name).includes(wanted),
  );
  if (close.length === 1) return close[0];
  const names = list.map((item) => item.name).join(", ");
  throw new ToolError(
    close.length > 1
      ? `More than one ${what} fits "${name}": ${close.map((item) => item.name).join(", ")}.`
      : `There is no ${what} called "${name}". The ${what === "person" ? "people" : "projects"} are: ${names}.`,
  );
}

function personId(
  people: WorkPerson[],
  name: string | undefined,
  current: string | null,
) {
  if (name === undefined) return current;
  if (NOBODY.has(squash(name))) return null;
  return byName(people, name, "person").id;
}

function projectId(
  projects: WorkProject[],
  name: string | undefined,
  current: string | null,
) {
  if (name === undefined) return current;
  if (NOBODY.has(squash(name))) return null;
  return byName(projects, name, "project").id;
}

function shiftDay(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekOf(value: string | undefined) {
  if (value === undefined) return null;
  const word = value.toLowerCase();
  const today = todayDay();
  const key =
    word === "this" || word === "this week"
      ? weekKey(today)
      : word === "last" || word === "last week"
        ? weekKey(shiftDay(today, -7))
        : word === "next" || word === "next week"
          ? weekKey(shiftDay(today, 7))
          : value.toUpperCase();
  const range = weekRange(key);
  if (!range)
    throw new ToolError(
      'week must be "this", "last", "next" or like 2026-W52.',
    );
  return range;
}

// ---- What Claude gets back ----

function row(task: WorkTask, origin: string) {
  return {
    task: task.code,
    title: task.title,
    project: task.projectName,
    assignee: task.personName,
    manager: task.managerName,
    end_date: task.date,
    week: weekLabel(task.date),
    status: TASK_STATUS_LABEL[task.status],
    link: `${origin}/tasks/${task.number}`,
  };
}

async function viewerOrStop() {
  const viewer = await getViewer();
  if (!viewer)
    throw new ToolError("Your GD account is not active. Sign in to GD again.");
  return viewer;
}

async function taskOrStop(args: Args) {
  const id = taskId(args);
  const task = await getTaskByCode(id);
  if (!task)
    throw new ToolError(`There is no task ${id}, or you cannot see it.`);
  return task;
}

function inputFrom(task: WorkTask): TaskInput {
  return {
    title: task.title,
    projectId: task.projectId,
    personId: task.personId,
    managerId: task.managerId,
    date: task.date,
    status: task.status,
    priority: task.priority,
    expectedHours: task.expectedHours,
    description: task.description,
    videoUrl: task.videoUrl,
    links: task.links,
  };
}

function done<T extends { ok: boolean }>(result: T) {
  if (!result.ok)
    throw new ToolError((result as unknown as { error: string }).error);
  return result;
}

// ---- The tools ----

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
};
const change = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false,
};

export const TOOLS: Tool[] = [
  {
    name: "list_projects",
    title: "List projects",
    description:
      "Lists the projects on the GD dashboard, with how many tasks each has in every status.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { title: "List projects", ...read },
    async run(_args, { origin }) {
      await viewerOrStop();
      const [projects, tasks] = await Promise.all([
        getWorkProjects(),
        getTasks({
          range: null,
          personId: null,
          projectId: null,
          status: null,
          search: "",
        }),
      ]);
      return {
        today: todayDay(),
        projects: projects.map((project) => {
          const mine = tasks.filter((task) => task.projectId === project.id);
          const counts = Object.fromEntries(
            TASK_STATUSES.map((item) => [
              TASK_STATUS_LABEL[item],
              mine.filter((task) => task.status === item).length,
            ]),
          );
          return {
            name: project.name,
            open_tasks: mine.filter((task) => task.status !== "done").length,
            tasks_by_status: counts,
            link: `${origin}/tasks/projects/${project.id}`,
          };
        }),
      };
    },
  },
  {
    name: "list_people",
    title: "List people",
    description:
      "Lists the people tasks can be given to (and made manager of), and says who you are signed in as.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { title: "List people", ...read },
    async run() {
      const viewer = await viewerOrStop();
      const people = await getWorkPeople();
      const me = people.find((person) => person.profileId === viewer.id);
      return {
        signed_in_as: viewer.displayName ?? viewer.fullName,
        your_name_in_tasks: me?.name ?? null,
        role: viewer.role,
        people: people.map((person) => person.name),
      };
    },
  },
  {
    name: "list_tasks",
    title: "List tasks",
    description: `Lists tasks, newest first. Every filter is optional. status: ${STATUS_WORDS}, or "open" for everything not done.`,
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Project name, e.g. Drive247.",
        },
        person: {
          type: "string",
          description: "Who is doing it (the assignee), e.g. Haris.",
        },
        status: {
          type: "string",
          description: `One of: ${TASK_STATUSES.join(", ")}, or "open".`,
        },
        week: {
          type: "string",
          description:
            'Week of the end date: "this", "last", "next" or an ISO week like 2026-W52.',
        },
        search: {
          type: "string",
          description: "Words in the title, or a task ID like DT-3.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 200,
          description: "How many, 50 if not given.",
        },
      },
      additionalProperties: false,
    },
    annotations: { title: "List tasks", ...read },
    async run(args, { origin }) {
      await viewerOrStop();
      const [people, projects] = await Promise.all([
        getWorkPeople(),
        getWorkProjects(),
      ]);
      const wantedStatus = text(args, "status", 40);
      const open = wantedStatus?.toLowerCase() === "open";
      const limit = Math.min(200, Math.max(1, Number(args.limit) || 50));
      const projectName = text(args, "project");
      const personName = text(args, "person");
      const tasks = await getTasks({
        range: weekOf(text(args, "week", 20)),
        personId:
          personName === undefined ? null : personId(people, personName, null),
        projectId:
          projectName === undefined
            ? null
            : projectId(projects, projectName, null),
        status:
          open || wantedStatus === undefined
            ? null
            : (status(args) as TaskStatus),
        search: text(args, "search") ?? "",
        limit: open ? 1000 : limit,
      });
      const shown = (
        open ? tasks.filter((task) => task.status !== "done") : tasks
      ).slice(0, limit);
      return {
        today: todayDay(),
        count: shown.length,
        tasks: shown.map((task) => row(task, origin)),
      };
    },
  },
  {
    name: "get_task",
    title: "Read a task",
    description:
      "Everything on one task: details, description, links, files, who is in its chat, and the latest chat messages and update lines.",
    inputSchema: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Task ID, like DT-12. T-12 is a task without a project.",
        },
        messages: {
          type: "integer",
          minimum: 0,
          maximum: 100,
          description: "How many of the latest chat messages, 30 if not given.",
        },
      },
      required: ["task"],
      additionalProperties: false,
    },
    annotations: { title: "Read a task", ...read },
    async run(args, { origin }) {
      await viewerOrStop();
      const task = await taskOrStop(args);
      const want =
        args.messages === undefined
          ? 30
          : Math.min(100, Math.max(0, Number(args.messages) || 0));
      const [messages, files, extra, people] = await Promise.all([
        want ? getTaskMessages(task.id) : Promise.resolve([]),
        getFiles({ kind: "task", id: task.id }),
        getTaskExtraPeople(task.id),
        getWorkPeople(),
      ]);
      const links = [
        ...(task.videoUrl ? [{ url: task.videoUrl, video: true }] : []),
        ...linkList(task.links).map((url) => ({ url, video: false })),
      ].map((link) => ({
        url: link.url,
        title: task.linkTitles[link.url] ?? null,
        site: describeLink(link.url).label,
        ...(link.video ? { is_task_video: true } : {}),
      }));
      return {
        ...row(task, origin),
        description: task.description,
        links,
        files: files.map((file) => ({
          name: file.name,
          type: file.type,
          size: file.size,
        })),
        also_in_chat: extra
          .map((id) => people.find((person) => person.id === id)?.name)
          .filter(Boolean),
        chat: messages
          .filter((message) => !message.deleted)
          .slice(-want)
          .map((message) => ({
            at: message.createdAt,
            from: message.authorName,
            ...(message.activity
              ? { update: `${message.authorName} ${message.body}` }
              : message.body
                ? { text: message.body }
                : {}),
            ...(message.files.length
              ? { files: message.files.map((file) => file.name) }
              : {}),
          })),
      };
    },
  },
  {
    name: "create_task",
    title: "Create a task",
    description:
      "Creates a task. The assignee and manager get an alert. Use the names from list_people and list_projects.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "What the task is." },
        project: { type: "string", description: "Project name." },
        assignee: { type: "string", description: "Who will do it." },
        manager: { type: "string", description: "Who manages it." },
        end_date: {
          type: "string",
          description: "End date, YYYY-MM-DD. Today if not given.",
        },
        status: {
          type: "string",
          description: `One of: ${TASK_STATUSES.join(", ")}. To do if not given.`,
        },
        description: { type: "string", description: "Details, plain text." },
      },
      required: ["title"],
      additionalProperties: false,
    },
    annotations: { title: "Create a task", ...change, idempotentHint: false },
    async run(args, { origin }) {
      await viewerOrStop();
      const title = text(args, "title");
      if (!title) throw new ToolError("Give the task a title.");
      const [people, projects] = await Promise.all([
        getWorkPeople(),
        getWorkProjects(),
      ]);
      const result = done(
        await createTask({
          title,
          projectId: projectId(projects, text(args, "project"), null),
          personId: personId(people, text(args, "assignee"), null),
          managerId: personId(people, text(args, "manager"), null),
          date: day(args, "end_date") ?? todayDay(),
          status: status(args) ?? "todo",
          priority: "medium",
          expectedHours: null,
          description: text(args, "description", 20000) ?? "",
        }),
      );
      const made = (result as { data: { number: number; code: string } }).data;
      const task = await getTaskByNumber(made.number);
      return { created: made.code, ...(task ? row(task, origin) : {}) };
    },
  },
  {
    name: "update_task",
    title: "Change a task",
    description:
      'Changes a task: status, title, project, assignee, manager, end date or description. Only what you send changes. Use "nobody" to clear the assignee or manager. Each change shows as an update line in the task chat and alerts the people on it.',
    inputSchema: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Task ID, like DT-12. T-12 is a task without a project.",
        },
        status: {
          type: "string",
          description: `One of: ${TASK_STATUSES.join(", ")}.`,
        },
        title: { type: "string" },
        project: { type: "string" },
        assignee: { type: "string" },
        manager: { type: "string" },
        end_date: { type: "string", description: "YYYY-MM-DD." },
        description: {
          type: "string",
          description: "Replaces the whole description.",
        },
      },
      required: ["task"],
      additionalProperties: false,
    },
    annotations: { title: "Change a task", ...change, idempotentHint: true },
    async run(args, { origin }) {
      await viewerOrStop();
      const task = await taskOrStop(args);
      const newStatus = status(args);
      const others = [
        "title",
        "project",
        "assignee",
        "manager",
        "end_date",
        "description",
      ].filter((key) => args[key] !== undefined);
      if (!others.length && !newStatus)
        throw new ToolError("Say what to change.");

      if (!others.length && newStatus) {
        done(await setTaskStatus(task.id, newStatus));
      } else {
        const [people, projects] = await Promise.all([
          getWorkPeople(),
          getWorkProjects(),
        ]);
        const input = inputFrom(task);
        const title = text(args, "title");
        if (title !== undefined && !title)
          throw new ToolError("A task needs a title.");
        done(
          await updateTask(task.id, {
            ...input,
            title: title ?? input.title,
            projectId: projectId(
              projects,
              text(args, "project"),
              input.projectId,
            ),
            personId: personId(people, text(args, "assignee"), input.personId),
            managerId: personId(
              people,
              text(args, "manager"),
              input.managerId ?? null,
            ),
            date: day(args, "end_date") ?? input.date,
            status: newStatus ?? input.status,
            description: text(args, "description", 20000) ?? input.description,
          }),
        );
      }
      const after = await getTaskByNumber(task.number);
      return {
        changed: after?.code ?? task.code,
        ...(after ? row(after, origin) : {}),
      };
    },
  },
  {
    name: "post_task_message",
    title: "Write in a task chat",
    description:
      "Posts a message in a task's chat, as you. The people on the task get an alert.",
    inputSchema: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Task ID, like DT-12. T-12 is a task without a project.",
        },
        text: {
          type: "string",
          description: "The message, up to 4000 letters.",
        },
      },
      required: ["task", "text"],
      additionalProperties: false,
    },
    annotations: {
      title: "Write in a task chat",
      ...change,
      idempotentHint: false,
    },
    async run(args, { origin }) {
      await viewerOrStop();
      const task = await taskOrStop(args);
      const body = text(args, "text", 4000);
      if (!body) throw new ToolError("Write the message first.");
      const sent = await sendTaskMessage(task.id, {
        body,
        files: [],
        replyTo: null,
      });
      if (!sent.ok && sent.error.startsWith("The message was not sent"))
        throw new ToolError(
          `${sent.error} Only owners and the people on the task (assignee, manager, people added to its chat) can write in its chat.`,
        );
      done(sent);
      return { posted_in: task.code, link: `${origin}/tasks/${task.number}` };
    },
  },
  {
    name: "add_task_link",
    title: "Add a link to a task",
    description:
      "Adds a link to a task's Resources, with an optional title. A video link (Kutshot, Loom, YouTube...) becomes the task's video if it has none.",
    inputSchema: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Task ID, like DT-12. T-12 is a task without a project.",
        },
        url: { type: "string" },
        title: { type: "string", description: "A short name for the link." },
      },
      required: ["task", "url"],
      additionalProperties: false,
    },
    annotations: {
      title: "Add a link to a task",
      ...change,
      idempotentHint: true,
    },
    async run(args, { origin }) {
      await viewerOrStop();
      const task = await taskOrStop(args);
      const url = safeHref(text(args, "url", 2000) ?? "");
      if (!url) throw new ToolError("That is not a web link.");
      const title = (text(args, "title", 120) ?? "").replace(/\s+/g, " ");
      const next = withNewLinks(
        {
          videoUrl: task.videoUrl ?? "",
          links: task.links,
          linkTitles: task.linkTitles,
        },
        [{ url, title }],
      );
      if (!next) throw new ToolError(`${task.code} already has that link.`);
      done(
        await updateTask(task.id, {
          ...inputFrom(task),
          videoUrl: next.videoUrl ?? task.videoUrl,
          links: next.links ?? task.links,
          linkTitles: next.linkTitles,
        }),
      );
      return {
        added_to: task.code,
        url,
        title: title || null,
        link: `${origin}/tasks/${task.number}`,
      };
    },
  },
];
