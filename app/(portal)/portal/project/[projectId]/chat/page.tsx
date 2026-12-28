import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { openClientProject } from "@/data/client-portal";
import { clientPage } from "@/lib/clients/pages";

export const metadata: Metadata = { title: "Chat" };

type Props = { params: Promise<{ projectId: string }> };

export default async function ClientChatPage({ params }: Props) {
  const { projectId } = await params;
  const { work } = await openClientProject(projectId);
  if (work.rooms.length)
    redirect(clientPage(projectId, `/chat/${work.rooms[0].id}`));
  return (
    <p className="text-muted-foreground m-auto px-6 text-sm">
      There is no chat for this project yet.
    </p>
  );
}
