"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  Banknote,
  BookOpen,
  CalendarPlus,
  FileSignature,
  FolderOpen,
  Handshake,
  MessagesSquare,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";

import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import {
  MeetingDialog,
  type ProjectMeetings,
} from "@/components/admin/clients/meeting-dialog";
import { PaymentsDialog } from "@/components/admin/clients/payments-dialog";
import { UnreadCount } from "@/components/admin/nav-count";
import { ICON_TOOL, IconTool } from "@/components/admin/icon-tool";
import { PageAlerts } from "@/components/admin/page-alerts";
import {
  ClientDialog,
  type ClientBox,
} from "@/components/admin/work/client-dialog";
import {
  DeleteProjectDialog,
  EditProjectDialog,
  ProjectResourcesDialog,
  type ProjectResources,
  type ResourcesTab,
} from "@/components/admin/work/project-dialogs";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ClientPayment } from "@/lib/clients/payments";
import type { ProjectClient } from "@/lib/clients/work";
import type { WorkProject } from "@/lib/work/tasks";

// In the address, from an alert about a shared file.
const FILES = "files";

export function ProjectHeader({
  project: saved,
  taskCount,
  canDelete,
  resources,
  clients,
  chat,
  meetings,
  contracts,
  payments,
  stats,
  action,
}: {
  project: WorkProject;
  taskCount: number;
  canDelete: boolean;
  resources: ProjectResources;
  // null for everyone but the Super Admin.
  clients: ProjectClient[] | null;
  // The chat with the client, once there is one.
  chat: { id: string; unread: number } | null;
  // null for anyone who does not run the project, or without a client.
  meetings: ProjectMeetings | null;
  // Contracts can be written before the client is invited.
  contracts: boolean;
  // Payment reminders. null for everyone but the Super Admin.
  payments: ClientPayment[] | null;
  // "3 tasks, 1 done"
  stats: string;
  // The main button of the page.
  action: React.ReactNode;
}) {
  const [renamed, setRenamed] = useState<string | null>(null);
  const project = { ...saved, name: renamed ?? saved.name };
  const [open, setOpen] = useState<
    "edit" | "delete" | "resources" | "meeting" | "payments" | ClientBox | null
  >(null);
  const [shelf, setShelf] = useState<ResourcesTab>("team");
  const show = (name: typeof open) => (on: boolean) =>
    setOpen(on ? name : null);

  // An alert about a shared file opens the files.
  const pathname = usePathname();
  const asked = useSearchParams().get("open") === FILES;
  const [answered, setAnswered] = useState(false);
  if (asked !== answered) {
    setAnswered(asked);
    if (asked) {
      setShelf("client");
      setOpen("resources");
    }
  }

  const invited = Boolean(clients?.length);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <ProjectLogo
        name={project.name}
        logo={project.logo}
        logoDark={project.logoDark}
        size="lg"
        className="max-sm:size-10"
      />
      <div className="min-w-0 flex-1 sm:basis-56">
        <h1 className="font-display text-foreground line-clamp-2 text-2xl leading-7 font-semibold tracking-[-0.035em] [overflow-wrap:anywhere] max-sm:text-xl max-sm:leading-6">
          {project.name}
        </h1>
        <p className="text-muted-foreground mt-0.5 text-[13px] tabular-nums">
          {stats}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full">
        <IconTool label="Resources" onClick={() => setOpen("resources")}>
          <FolderOpen />
        </IconTool>
        <IconTool
          label="Onboarding"
          href={`/tasks/projects/${project.id}/onboarding`}
        >
          <BookOpen />
        </IconTool>
        {chat ? (
          <IconTool label="Client chat" href={`/chat/${chat.id}`}>
            <MessagesSquare />
            <UnreadCount
              count={chat.unread}
              className="absolute -top-1.5 -right-1.5"
            />
          </IconTool>
        ) : null}
        {meetings ? (
          <WriteOnly>
            <IconTool label="Client meeting" onClick={() => setOpen("meeting")}>
              <CalendarPlus />
            </IconTool>
          </WriteOnly>
        ) : null}
        {contracts ? (
          <IconTool
            label="Contracts"
            href={`/tasks/projects/${project.id}/contracts`}
          >
            <FileSignature />
          </IconTool>
        ) : null}
        {payments && invited ? (
          <IconTool label="Payments" onClick={() => setOpen("payments")}>
            <Banknote />
          </IconTool>
        ) : null}
        {clients && !invited ? (
          <IconTool label="Invite client" onClick={() => setOpen("invite")}>
            <Handshake />
          </IconTool>
        ) : null}
        <MoreMenu
          clients={invited ? () => setOpen("clients") : null}
          onEdit={() => setOpen("edit")}
          onDelete={canDelete ? () => setOpen("delete") : null}
        />
        {action}
      </div>

      <EditProjectDialog
        project={project}
        onName={setRenamed}
        open={open === "edit"}
        onOpenChange={show("edit")}
      />
      <DeleteProjectDialog
        project={project}
        taskCount={taskCount}
        open={open === "delete"}
        onOpenChange={show("delete")}
      />
      <ProjectResourcesDialog
        project={project}
        resources={resources}
        tab={shelf}
        onTab={setShelf}
        open={open === "resources"}
        onOpenChange={(on) => {
          show("resources")(on);
          if (!on && asked) window.history.replaceState(null, "", pathname);
        }}
      />
      {open === "resources" && shelf === "client" ? (
        <PageAlerts path={`${pathname}?open=${FILES}`} />
      ) : null}
      {meetings ? (
        <MeetingDialog
          projectId={project.id}
          meetings={meetings}
          open={open === "meeting"}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {payments && clients && invited ? (
        <PaymentsDialog
          projectId={project.id}
          payments={payments}
          clients={clients.map((client) => client.name)}
          open={open === "payments"}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {clients ? (
        <ClientDialog
          projectId={project.id}
          projectName={project.name}
          clients={clients}
          box={open === "clients" || open === "invite" ? open : null}
          onBox={setOpen}
        />
      ) : null}
    </div>
  );
}

function MoreMenu({
  clients,
  onEdit,
  onDelete,
}: {
  clients: (() => void) | null;
  onEdit: () => void;
  onDelete: (() => void) | null;
}) {
  const canChange = useCanChange();
  if (!clients && !canChange && !onDelete) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="More"
          className={ICON_TOOL}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {clients ? (
          <DropdownMenuItem onSelect={clients}>
            <Handshake />
            Clients
          </DropdownMenuItem>
        ) : null}
        {canChange ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil />
            Edit project
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            <Trash2 />
            Delete project
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
