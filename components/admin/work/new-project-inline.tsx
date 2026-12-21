"use client";

import { useRouter } from "next/navigation";

import { AddProjectButton } from "@/components/admin/work/fields";

export function NewProjectInline() {
  const router = useRouter();
  return (
    <AddProjectButton
      onCreated={(project) => router.push(`/tasks/projects/${project.id}`)}
    />
  );
}
