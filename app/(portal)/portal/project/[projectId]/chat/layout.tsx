import { ClientRoomList } from "@/components/portal/work/client-rooms";
import { openClientProject } from "@/data/client-portal";
import { FULL_BLEED } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export default async function ClientChatLayout({
  params,
  children,
}: Readonly<{
  params: Promise<{ projectId: string }>;
  children: React.ReactNode;
}>) {
  const { projectId } = await params;
  const { work } = await openClientProject(projectId);
  return (
    <div data-sales="page" className={cn(FULL_BLEED, "flex")}>
      <ClientRoomList projectId={projectId} rooms={work.rooms} />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
