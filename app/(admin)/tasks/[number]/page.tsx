import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TaskEditor } from "@/components/admin/work/task-editor";
import { requireTab } from "@/data/auth";
import {
  getFiles,
  getTaskByNumber,
  getTaskExtraPeople,
  getTaskKeys,
  getTaskMessages,
  getWorkPeople,
  getWorkProjects,
} from "@/data/work";
import { canChange } from "@/lib/team/tabs";
import { taskCode } from "@/lib/work/tasks";

type Props = { params: Promise<{ number: string }> };

function parseNumber(value: string) {
  const match = /^(?:t-?)?(\d{1,9})$/i.exec(value);
  return match ? Number(match[1]) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const number = parseNumber((await params).number);
  return { title: number ? taskCode(number) : "Task" };
}

export default async function TaskPage({ params }: Props) {
  const viewer = await requireTab("projects");
  const number = parseNumber((await params).number);
  if (!number) notFound();

  const [task, people, projects] = await Promise.all([
    getTaskByNumber(number),
    getWorkPeople(),
    getWorkProjects(),
  ]);
  if (!task) notFound();

  const [extraIds, messages, files] = await Promise.all([
    getTaskExtraPeople(task.id),
    getTaskMessages(task.id),
    getFiles({ kind: "task", id: task.id }),
  ]);
  const mine = people.find((person) => person.profileId === viewer.id);
  const onTask =
    viewer.role === "owner" ||
    Boolean(
      mine &&
      (task.personId === mine.id ||
        task.managerId === mine.id ||
        extraIds.includes(mine.id)),
    );

  const keys = onTask ? await getTaskKeys(task.id) : null;

  return (
    <TaskEditor
      task={task}
      extraIds={extraIds}
      people={people}
      projects={projects}
      canDelete={
        viewer.role === "owner" ||
        (canChange(viewer, "projects") && task.createdBy === viewer.id)
      }
      files={files}
      keys={keys}
      chat={{
        me: viewer.id,
        owner: viewer.role === "owner",
        onTask,
        linked: Boolean(mine),
        messages: onTask ? messages : [],
      }}
    />
  );
}
