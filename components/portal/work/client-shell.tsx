"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  Check,
  ChevronsUpDown,
  CircleGauge,
  FileSignature,
  FolderOpen,
  ListChecks,
  LogOut,
  MessagesSquare,
} from "lucide-react";

import { saveTimezone } from "@/app/(portal)/portal/project/actions";
import { signOutClient } from "@/app/(portal)/portal/sign-in/actions";
import { RefreshOld } from "@/components/admin/ahead";
import { DownloadApp } from "@/components/admin/install-app";
import { KeyFocus } from "@/components/admin/key-focus";
import { NavCount } from "@/components/admin/nav-count";
import { OnlinePing } from "@/components/admin/online-ping";
import { PushSetup } from "@/components/admin/push-prompt";
import {
  MainNav,
  NavLink,
  PageFrame,
  SideBar,
} from "@/components/admin/shell-parts";
import { ShellFrame } from "@/components/admin/theme-toggle";
import { ChatButton, ThemeButton } from "@/components/admin/top-bar";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ClientViewer } from "@/data/portal";
import { FOCUS_RING } from "@/lib/admin-ui";
import { clientPage } from "@/lib/clients/pages";
import type { ClientProject } from "@/lib/clients/work";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const REFRESH_MS = 60_000;

// Tasks change without an alert, so the page looks again now and then.
function useFresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) router.refresh();
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
}

function useTimezone(saved: string | null) {
  const router = useRouter();
  const told = useRef(false);
  useEffect(() => {
    // Once per visit, so two devices in two places do not keep changing it.
    if (told.current) return;
    told.current = true;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || zone === saved) return;
    void saveTimezone(zone).then(
      (done) => (done ? router.refresh() : null),
      () => null,
    );
  }, [saved, router]);
}

export function ClientShell({
  viewer,
  project,
  projects,
  older,
  unread,
  waiting,
  timezone,
  pushKey,
  bell,
  theme,
  sidebarOpen,
  children,
}: {
  viewer: ClientViewer;
  project: ClientProject;
  projects: ClientProject[];
  // Projects shared the old way, on their own pages.
  older: { id: string; name: string }[];
  // Messages not read yet, and contracts that wait for an answer.
  unread: number;
  waiting: number;
  timezone: string | null;
  pushKey: string | null;
  bell: React.ReactNode;
  theme: Theme;
  sidebarOpen: boolean;
  children: React.ReactNode;
}) {
  const here = usePathname();
  useFresh();
  useTimezone(timezone);
  const page = (place: string) => clientPage(project.id, place);
  const isHere = (place: string) =>
    place
      ? here === page(place) || here.startsWith(`${page(place)}/`)
      : here === page("");

  return (
    <TooltipProvider>
      <KeyFocus />
      <OnlinePing />
      <RefreshOld />
      <PushSetup pushKey={pushKey} />
      <ShellFrame defaultTheme={theme} defaultOpen={sidebarOpen}>
        <SideBar
          footer={
            <>
              <DownloadApp />
              <Account viewer={viewer} href={page("/profile")} />
            </>
          }
        >
          <MainNav>
            {[
              { place: "", label: "Dashboard", icon: CircleGauge },
              { place: "/tasks", label: "Tasks", icon: ListChecks },
              {
                place: "/chat",
                label: "Chat",
                icon: MessagesSquare,
                count: unread,
              },
              {
                place: "/contract",
                label: "Contract",
                icon: FileSignature,
                count: waiting,
              },
              { place: "/resources", label: "Resources", icon: FolderOpen },
            ].map(({ place, label, icon, count }) => (
              <NavLink
                key={place}
                href={page(place)}
                label={label}
                icon={icon}
                active={isHere(place)}
                count={count ? <NavCount count={count} /> : null}
              />
            ))}
          </MainNav>
        </SideBar>

        <PageFrame
          start={
            <Projects project={project} projects={projects} older={older} />
          }
          icons={
            <>
              <ThemeButton />
              <ChatButton unread={unread} href={page("/chat")} />
              {bell}
            </>
          }
        >
          {children}
        </PageFrame>
      </ShellFrame>
    </TooltipProvider>
  );
}

function Account({ viewer, href }: { viewer: ClientViewer; href: string }) {
  return (
    <div className="flex h-11 items-center gap-2.5 rounded-lg px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
      <Link
        href={href}
        aria-label="Your profile"
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg group-data-[collapsible=icon]:hidden",
          FOCUS_RING,
        )}
      >
        <Avatar className="size-7 shrink-0 rounded-full after:hidden">
          {viewer.photo ? <AvatarImage src={viewer.photo} alt="" /> : null}
          <AvatarFallback className="bg-brand text-gd-ink text-[10px] font-semibold">
            {viewer.initials}
          </AvatarFallback>
        </Avatar>
        <span className="min-w-0 flex-1">
          <span className="text-sidebar-accent-foreground block truncate text-[13px] leading-4.5 font-semibold">
            {viewer.fullName}
          </span>
          <span className="text-sidebar-foreground block truncate text-[11px] leading-4">
            {viewer.email}
          </span>
        </span>
      </Link>
      <form action={signOutClient} className="shrink-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="submit"
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground size-10 md:size-8"
            >
              <LogOut />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Sign out</TooltipContent>
        </Tooltip>
      </form>
    </div>
  );
}

function Projects({
  project,
  projects,
  older,
}: {
  project: ClientProject;
  projects: ClientProject[];
  older: { id: string; name: string }[];
}) {
  const logo = (item: ClientProject) => (
    <ProjectLogo
      name={item.name}
      logo={item.logo}
      logoDark={item.logoDark}
      size="sm"
    />
  );
  const name = (
    <span className="min-w-0 truncate text-sm font-semibold">
      {project.name}
    </span>
  );
  if (projects.length + older.length < 2)
    return (
      <div className="flex min-w-0 items-center gap-2">
        {logo(project)}
        {name}
      </div>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`${project.name}, change project`}
          className="h-10 min-w-0 shrink gap-2 px-2 md:h-8"
        >
          {logo(project)}
          {name}
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {projects.map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link href={clientPage(item.id)}>
              {logo(item)}
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              {item.id === project.id ? <Check /> : null}
            </Link>
          </DropdownMenuItem>
        ))}
        {older.map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link href={`/portal/${item.id}`}>
              <ProjectLogo name={item.name} />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
