import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProjectHere } from "@/components/admin/work/project-here";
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

  const [extraIds, messages, files, taskKeys] = await Promise.all([
    getTaskExtraPeople(task.id),
    getTaskMessages(task.id),
    getFiles({ kind: "task", id: task.id }),
    getTaskKeys(task.id),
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

  return (
    <>
      <ProjectHere id={task.projectId} />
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
        keys={onTask ? taskKeys : null}
        chat={{
          me: viewer.id,
          owner: viewer.role === "owner",
          onTask,
          linked: Boolean(mine),
          messages: onTask ? messages : [],
        }}
      />
    </>
  );
}
