import type { TaskPriority, TaskStatus } from "@/lib/work/tasks";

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
  // DT-12: the letters of the project and the task's place in it.
  code: string;
  title: string;
  priority: TaskPriority;
  personName: string | null;
  photo: string | null;
  status: TaskStatus;
  date: string;
};

export type ClientProject = {
  id: string;
  name: string;
  logo: string | null;
  logoDark: string | null;
};

export type ClientRoom = { id: string; name: string; unread: number };

export type ClientWork = {
  projects: ClientProject[];
  project: ClientProject | null;
  channelId: string | null;
  // The chat everyone on the project is in has no name and comes first.
  rooms: ClientRoom[];
  // Where the client's browser said it is, once they opened the page.
  timezone: string | null;
  // Messages from the team this client has not opened yet.
  unread: number;
  tasks: ClientTask[];
};

export const roomName = (room: Pick<ClientRoom, "name">) =>
  room.name || "Project team";
