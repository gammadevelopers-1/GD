"use client";

import { Fragment, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  Eye,
  ListChecks,
  Settings,
  UserRound,
} from "lucide-react";
import { CanChangeProvider } from "@/components/admin/can-change";
import { WaitIcon } from "@/components/admin/link-wait";
import { GlobalSearch } from "@/components/admin/global-search";
import { DownloadApp } from "@/components/admin/install-app";
import { KeyFocus } from "@/components/admin/key-focus";
import { SidebarLink } from "@/components/admin/sidebar-link";
import { ShellFrame } from "@/components/admin/theme-toggle";
import { ThemeButton } from "@/components/admin/top-bar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { Theme } from "@/lib/theme";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarFooter,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Viewer } from "@/data/auth";
import { SIDEBAR_ITEM } from "@/lib/admin-ui";
import { useProjectHere } from "@/lib/hooks/use-project-here";
import {
  canChange as canEditTab,
  canChangePath,
  canSee,
  isTabPath,
  TABS,
  type Tab,
} from "@/lib/team/tabs";
import { cn } from "@/lib/utils";

export function AdminShell({
  viewer,
  bell,
  notice,
  chat,
  counts,
  lights,
  projects,
  account,
  defaultSidebarOpen,
  closedGroups,
  defaultTheme,
  children,
}: {
  viewer: Viewer;
  bell: React.ReactNode;
  // A new announcement, over the whole width at the top.
  notice: React.ReactNode;
  chat: React.ReactNode;
  // Numbers next to a tab, by its key.
  counts: Record<string, React.ReactNode>;
  // The same news on a closed group, by its label, and on the phone's menu button.
  lights: Record<string, React.ReactNode>;
  // The rows under Projects.
  projects: React.ReactNode;
  account: React.ReactNode;
  defaultSidebarOpen: boolean;
  // The cookie names of the groups this person closed.
  closedGroups: string[];
  defaultTheme: Theme;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const canChange = canChangePath(viewer, pathname);
  const mine = TABS.filter((tab) => canSee(viewer, tab.key));
  const levels = useMemo(
    () =>
      Object.fromEntries(
        TABS.filter((tab) => canSee(viewer, tab.key)).map((tab) => [
          tab.key,
          canEditTab(viewer, tab.key) ? ("write" as const) : ("read" as const),
        ]),
      ),
    [viewer],
  );
  const access = useMemo(
    () => ({ here: canChange, levels }),
    [canChange, levels],
  );
  const main = mine.filter(
    (tab) => !tab.group && !tab.topBar && !tab.inAccount,
  );
  const groups = GROUPS.map((group) => ({
    ...group,
    tabs: mine.filter((tab) => tab.group === group.label),
  })).filter((group) => group.tabs.length);
  const pages = [
    ...mine,
    ...(canSee(viewer, "projects")
      ? [{ label: "All tasks", href: "/tasks", icon: ListChecks }]
      : []),
    { label: "Profile", href: "/profile", icon: UserRound },
    { label: "Settings", href: "/settings", icon: Settings },
  ];

  return (
    <TooltipProvider>
      <KeyFocus />
      <ShellFrame defaultTheme={defaultTheme} defaultOpen={defaultSidebarOpen}>
        {notice}
        <Sidebar
          collapsible="icon"
          className="border-r-0! group-data-[collapsible=icon]:[&_[data-sidebar=sidebar]]:overflow-hidden md:[&_[data-sidebar=sidebar]]:bg-transparent"
        >
          <SidebarContent className="pt-2">
            <SidebarGroup className="group-data-[collapsible=icon]:p-1">
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {main.map((tab) =>
                    tab.key === "projects" ? (
                      <ProjectsLink
                        key={tab.key}
                        tab={tab}
                        pathname={pathname}
                        count={counts[tab.key]}
                        defaultOpen={!closedGroups.includes("projects_nav")}
                      >
                        {projects}
                      </ProjectsLink>
                    ) : (
                      <NavLink
                        key={tab.key}
                        tab={tab}
                        pathname={pathname}
                        count={counts[tab.key]}
                      />
                    ),
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            {groups.map((group) => (
              <Fragment key={group.cookie}>
                <SidebarSeparator className="mx-4.5 my-1 h-px group-data-[collapsible=icon]:mx-1" />
                <NavGroup
                  label={group.label}
                  cookie={group.cookie}
                  defaultOpen={!closedGroups.includes(group.cookie)}
                  light={lights[group.label]}
                >
                  {group.tabs.map((tab) => (
                    <NavLink
                      key={tab.key}
                      tab={tab}
                      pathname={pathname}
                      count={counts[tab.key]}
                    />
                  ))}
                </NavGroup>
              </Fragment>
            ))}
          </SidebarContent>

          <SidebarFooter className="pb-3 group-data-[collapsible=icon]:p-1">
            <DownloadApp />
            {account}
          </SidebarFooter>

          <SidebarRail />
        </Sidebar>

        {/* With the sidebar closed the page uses the room it leaves. */}
        <SidebarInset className="text-foreground min-w-0 overflow-x-clip bg-transparent [--side:1rem] sm:[--side:1.5rem] lg:[--side:2rem] lg:peer-data-[state=collapsed]:[--container-6xl:100rem] lg:peer-data-[state=collapsed]:[--side:1.25rem] xl:[--side:2.5rem]">
          <header className="sticky top-(--notice) z-30 flex h-14 items-center gap-2 px-(--side) backdrop-blur-xl transition-[padding] duration-200 ease-linear">
            <span className="relative -ml-2 shrink-0">
              <SidebarTrigger className="size-10 text-black/60 hover:text-black md:size-8" />
              {lights.menu}
            </span>
            <GlobalSearch pages={pages} />
            <div className="-mr-2 ml-auto flex shrink-0 items-center md:mr-0 md:gap-1.5">
              {canChange ? null : (
                <span className="bg-muted text-muted-foreground mr-1 flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium max-sm:hidden">
                  <Eye className="size-3.5" />
                  View only
                </span>
              )}
              <ThemeButton />
              {chat}
              {bell}
            </div>
          </header>
          <div className="min-w-0 px-(--side) pt-2 pb-8 transition-[padding] duration-200 ease-linear sm:pb-10 md:pt-3">
            <CanChangeProvider value={access}>{children}</CanChangeProvider>
          </div>
        </SidebarInset>
      </ShellFrame>
    </TooltipProvider>
  );
}

const GROUPS = [
  { label: "Company", cookie: "company_nav" },
  { label: "Employees", cookie: "employees_nav" },
  { label: "Sales", cookie: "sales_nav" },
] as const;

// Open or closed, remembered on this device.
function useRemembered(cookie: string, defaultOpen: boolean) {
  const [open, setOpen] = useState(defaultOpen);
  return [
    open,
    (next: boolean) => {
      setOpen(next);
      document.cookie = `${cookie}=${next ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`;
    },
  ] as const;
}

function ProjectsLink({
  tab,
  pathname,
  count,
  defaultOpen,
  children,
}: {
  tab: Tab;
  pathname: string;
  count: React.ReactNode;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useRemembered("projects_nav", defaultOpen);
  const here = useProjectHere();

  return (
    <Collapsible asChild open={open} onOpenChange={setOpen}>
      <SidebarMenuItem>
        <SidebarMenuButton
          asChild
          size="lg"
          isActive={isTabPath(tab, pathname) && !(open && here)}
          tooltip={tab.label}
          className={cn(
            SIDEBAR_ITEM,
            "pr-9 group-data-[collapsible=icon]:pr-0 max-md:pr-12!",
          )}
        >
          <SidebarLink href={tab.href}>
            <WaitIcon icon={tab.icon} />
            <span className="group-data-[collapsible=icon]:hidden">
              {tab.label}
            </span>
            {count}
          </SidebarLink>
        </SidebarMenuButton>
        <CollapsibleTrigger asChild>
          <SidebarMenuAction
            aria-label={open ? "Hide the projects" : "Show the projects"}
            className="top-1! right-1 z-20 size-6 max-md:top-0.5! max-md:size-10"
          >
            <ChevronDown
              className={cn(
                "transition-transform duration-200 motion-reduce:transition-none",
                !open && "-rotate-90",
              )}
            />
          </SidebarMenuAction>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-0.5">{children}</CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function NavGroup({
  label,
  cookie,
  defaultOpen,
  light,
  children,
}: {
  label: string;
  cookie: string;
  defaultOpen: boolean;
  light: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useRemembered(cookie, defaultOpen);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <SidebarGroup className="pt-0 group-data-[collapsible=icon]:p-1">
        <SidebarGroupLabel
          asChild
          className="text-sidebar-foreground hover:bg-sidebar-accent h-8 px-2.5 text-xs font-normal group-data-[collapsible=icon]:hidden max-md:h-10"
        >
          <CollapsibleTrigger>
            {label}
            {open ? null : light}
            <ChevronDown
              className={cn(
                "ml-auto transition-transform duration-200 motion-reduce:transition-none",
                !open && "-rotate-90",
              )}
            />
          </CollapsibleTrigger>
        </SidebarGroupLabel>
        <CollapsibleContent
          forceMount
          className="group-data-[collapsible=icon]:block! data-[state=closed]:hidden"
        >
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">{children}</SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}

function NavLink({
  tab,
  pathname,
  count,
}: {
  tab: Tab;
  pathname: string;
  count?: React.ReactNode;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        size="lg"
        isActive={isTabPath(tab, pathname)}
        tooltip={tab.label}
        className={SIDEBAR_ITEM}
      >
        <SidebarLink href={tab.href}>
          <WaitIcon icon={tab.icon} />
          <span className="group-data-[collapsible=icon]:hidden">
            {tab.label}
          </span>
          {count}
        </SidebarLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
