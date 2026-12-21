import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TaskEditor } from "@/components/admin/work/task-editor";
import { requireViewer } from "@/data/auth";
import { getTaskByNumber, getWorkPeople, getWorkProjects } from "@/data/work";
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
  const viewer = await requireViewer();
  const number = parseNumber((await params).number);
  if (!number) notFound();

  const [task, people, projects] = await Promise.all([
    getTaskByNumber(number),
    getWorkPeople(),
    getWorkProjects(),
  ]);
  if (!task) notFound();

  return (
    <TaskEditor
      task={task}
      people={people}
      projects={projects}
      canDelete={viewer.role === "owner"}
    />
  );
}
