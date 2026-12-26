"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, ChevronsUpDown, LogOut } from "lucide-react";

import { signOutClient } from "@/app/(portal)/portal/sign-in/actions";
import { ChannelRoom } from "@/components/admin/chat/channel-room";
import { UnreadCount } from "@/components/admin/nav-count";
import { OnlinePing } from "@/components/admin/online-ping";
import { ShellFrame } from "@/components/admin/theme-toggle";
import { ThemeButton } from "@/components/admin/top-bar";
import { ProjectLogo } from "@/components/admin/work/project-logo";
import { WeekView } from "@/components/portal/work/week-view";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ChatMessage } from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";
import type { ClientProject, ClientWork } from "@/lib/clients/work";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const REFRESH_MS = 60_000;
const WIDE = "(min-width: 1024px)";

function useWide() {
  return useSyncExternalStore(
    (change) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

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

export function ClientScreen({
  me,
  project,
  work,
  today,
  chat,
  older,
  theme,
}: {
  me: string;
  project: ClientProject;
  work: ClientWork;
  today: string;
  chat: {
    id: string;
    people: ChatPerson[];
    messages: ChatMessage[];
    hasEarlier: boolean;
  } | null;
  // Projects shared the old way, on their own pages.
  older: { id: string; name: string }[];
  theme: Theme;
}) {
  const [tab, setTab] = useState<"work" | "chat">("work");
  const wide = useWide();
  useFresh();

  return (
    <TooltipProvider>
      <ShellFrame defaultTheme={theme} defaultOpen>
        <OnlinePing />
        <div
          data-sales="page"
          className="bg-background flex h-[calc(100dvh-var(--chat-keyboard,0px))] w-full min-w-0 flex-col"
        >
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-black/[0.07] px-4 sm:px-6">
            <Projects
              project={project}
              projects={work.projects}
              older={older}
            />
            <div className="-mr-2 ml-auto flex shrink-0 items-center md:mr-0">
              <ThemeButton />
              <form action={signOutClient}>
                <Button
                  type="submit"
                  variant="ghost"
                  aria-label="Sign out"
                  className="h-10 md:h-8"
                >
                  <LogOut />
                  <span className="max-sm:hidden">Sign out</span>
                </Button>
              </form>
            </div>
          </header>

          {chat ? (
            <Tabs
              value={tab}
              onValueChange={(next) => setTab(next as typeof tab)}
              className="shrink-0 border-b border-black/[0.07] p-2 lg:hidden"
            >
              <TabsList className="h-11! w-full">
                <TabsTrigger value="work">Progress</TabsTrigger>
                <TabsTrigger value="chat">
                  Chat
                  {tab === "chat" ? null : <UnreadCount count={work.unread} />}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}

          <div className="flex min-h-0 flex-1">
            <main
              className={cn(
                "min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6",
                chat && tab === "chat" && "max-lg:hidden",
              )}
            >
              <div className="mx-auto max-w-3xl">
                <WeekView tasks={work.tasks} today={today} />
              </div>
            </main>
            {chat ? (
              <ChannelRoom
                channelId={chat.id}
                title="Chat with the team"
                heading="h2"
                me={me}
                people={chat.people}
                initial={chat.messages}
                hasEarlier={chat.hasEarlier}
                searchable={false}
                open={wide || tab === "chat"}
                className={cn(
                  "w-full shrink-0 border-black/[0.07] lg:w-[26rem] lg:border-l",
                  tab === "chat" || "max-lg:hidden",
                )}
              />
            ) : null}
          </div>
        </div>
      </ShellFrame>
    </TooltipProvider>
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
  const logo = (item: ClientProject, size: "sm" | "md") => (
    <ProjectLogo
      name={item.name}
      logo={item.logo}
      logoDark={item.logoDark}
      size={size}
      className={size === "md" ? "size-8" : undefined}
    />
  );
  const name = (
    <span className="min-w-0 truncate text-[15px] font-semibold">
      {project.name}
    </span>
  );
  if (projects.length + older.length < 2)
    return (
      <div className="flex min-w-0 items-center gap-2.5">
        {logo(project, "md")}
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
          className="-ml-2 h-10 min-w-0 shrink gap-2.5 px-2"
        >
          {logo(project, "md")}
          {name}
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {projects.map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link href={`/portal?project=${item.id}`}>
              {logo(item, "sm")}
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
