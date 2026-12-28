import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { ProjectHere } from "@/components/admin/work/project-here";
import { TaskEditor } from "@/components/admin/work/task-editor";
import { requireTab } from "@/data/auth";
import {
  getFiles,
  getTaskChatFiles,
  getTaskByCode,
  getTaskExtraPeople,
  getTaskKeys,
  getTaskMessages,
  getWorkPeople,
  getWorkProjects,
} from "@/data/work";
import { canChange } from "@/lib/team/tabs";

const findTask = cache(getTaskByCode);

type Props = { params: Promise<{ number: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const task = await findTask((await params).number);
  return { title: task?.code ?? "Task" };
}

export default async function TaskPage({ params }: Props) {
  const viewer = await requireTab("projects");
  const [task, people, projects] = await Promise.all([
    findTask((await params).number),
    getWorkPeople(),
    getWorkProjects(),
  ]);
  if (!task) notFound();

  const [extraIds, messages, files, chatFiles, taskKeys] = await Promise.all([
    getTaskExtraPeople(task.id),
    getTaskMessages(task.id),
    getFiles({ kind: "task", id: task.id }),
    getTaskChatFiles(task.id),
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
          files: onTask ? chatFiles : [],
        }}
      />
    </>
  );
}
