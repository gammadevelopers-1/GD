"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  CalendarPlus,
  FileSignature,
  FolderOpen,
  Handshake,
  MessagesSquare,
  Pencil,
  Trash2,
} from "lucide-react";

import { AheadLink } from "@/components/admin/ahead";
import { WriteOnly } from "@/components/admin/can-change";
import {
  MeetingDialog,
  type ProjectMeetings,
} from "@/components/admin/clients/meeting-dialog";
import { UnreadCount } from "@/components/admin/nav-count";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  // The main button of the page.
  action: React.ReactNode;
}) {
  const [renamed, setRenamed] = useState<string | null>(null);
  const project = { ...saved, name: renamed ?? saved.name };
  const [open, setOpen] = useState<
    "edit" | "delete" | "resources" | "meeting" | ClientBox | null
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

  return (
    <div className="flex flex-wrap items-center gap-3">
      <ProjectLogo
        name={project.name}
        logo={project.logo}
        logoDark={project.logoDark}
        size="lg"
        className="max-sm:size-10"
      />
      <h1 className="font-display text-foreground line-clamp-2 min-w-0 flex-1 text-2xl leading-8 font-semibold tracking-[-0.035em] [overflow-wrap:anywhere] max-sm:text-xl max-sm:leading-7 sm:basis-64">
        {project.name}
      </h1>
      <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:flex-wrap [&>[data-variant=admin-cta]]:max-sm:grow">
        <WriteOnly>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Edit project"
                className="size-10 md:size-8"
                onClick={() => setOpen("edit")}
              >
                <Pencil />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Edit project</TooltipContent>
          </Tooltip>
        </WriteOnly>
        {canDelete ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Delete project"
                className="hover:bg-destructive/10 hover:text-destructive size-10 md:size-8"
                onClick={() => setOpen("delete")}
              >
                <Trash2 />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delete project</TooltipContent>
          </Tooltip>
        ) : null}
        <Button
          type="button"
          variant="outline"
          aria-label="Resources"
          className="h-10 md:h-8"
          onClick={() => setOpen("resources")}
        >
          <FolderOpen />
          <span className="max-lg:hidden">Resources</span>
        </Button>
        {chat ? (
          <Button asChild variant="outline" className="h-10 md:h-8">
            <AheadLink href={`/chat/${chat.id}`} aria-label="Client chat">
              <MessagesSquare />
              <span className="max-lg:hidden">Client chat</span>
              <UnreadCount count={chat.unread} />
            </AheadLink>
          </Button>
        ) : null}
        {meetings ? (
          <WriteOnly>
            <Button
              type="button"
              variant="outline"
              aria-label="Client meeting"
              className="h-10 md:h-8"
              onClick={() => setOpen("meeting")}
            >
              <CalendarPlus />
              <span className="max-lg:hidden">Meeting</span>
            </Button>
          </WriteOnly>
        ) : null}
        {contracts ? (
          <Button asChild variant="outline" className="h-10 md:h-8">
            <AheadLink
              href={`/tasks/projects/${project.id}/contracts`}
              aria-label="Contracts"
            >
              <FileSignature />
              <span className="max-lg:hidden">Contracts</span>
            </AheadLink>
          </Button>
        ) : null}
        {clients ? (
          <Button
            type="button"
            variant="outline"
            aria-label={clients.length ? "Clients" : "Invite client"}
            className="h-10 md:h-8"
            onClick={() => setOpen(clients.length ? "clients" : "invite")}
          >
            <Handshake />
            <span className="max-lg:hidden">
              {clients.length ? "Clients" : "Invite client"}
            </span>
          </Button>
        ) : null}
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
