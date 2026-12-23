"use client";

import { usePathname } from "next/navigation";
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  CircleGauge,
  FilePenLine,
  FolderKanban,
  Inbox,
  KanbanSquare,
  ListChecks,
  ListTodo,
  Megaphone,
  MessagesSquare,
  UsersRound,
} from "lucide-react";
import { WaitIcon } from "@/components/admin/link-wait";
import { KeyFocus } from "@/components/admin/key-focus";
import { SidebarLink } from "@/components/admin/sidebar-link";
import { ShellFrame } from "@/components/admin/theme-toggle";
import type { Theme } from "@/lib/theme";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AppRole, Viewer } from "@/data/auth";
import { SIDEBAR_ITEM } from "@/lib/admin-ui";
import type { SalesAccess } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

type NavLinkItem = {
  label: string;
  href: string;
  icon: typeof CircleGauge;
  inProgress?: boolean;
  exact?: boolean;
  also?: string;
};

type NavItem = NavLinkItem & { roles: AppRole[]; hidden?: boolean };

const salesNav: (NavLinkItem & { need: "use" | "setup" | "review" })[] = [
  { label: "Today", href: "/sales", icon: ListTodo, need: "use", exact: true },
  {
    label: "Campaigns",
    href: "/sales/campaigns",
    icon: Megaphone,
    need: "use",
    also: "/sales/people/",
  },
  {
    label: "Pipeline",
    href: "/sales/pipeline",
    icon: KanbanSquare,
    need: "use",
  },
  {
    label: "Calendar",
    href: "/sales/calendar",
    icon: CalendarDays,
    need: "use",
    also: "/sales/meetings/",
  },
  {
    label: "Jobs",
    href: "/sales/jobs",
    icon: BriefcaseBusiness,
    need: "use",
  },
];

const workspaceNav: NavItem[] = [
  {
    label: "Team chat",
    href: "/chat",
    icon: MessagesSquare,
    roles: ["owner", "member", "finance"],
  },
  {
    label: "Tasks",
    href: "/tasks",
    icon: ListChecks,
    roles: ["owner", "member", "finance"],
  },
  {
    label: "Overview",
    href: "/dashboard",
    icon: CircleGauge,
    hidden: true,
    roles: ["owner", "member", "finance"],
  },
  {
    label: "Projects",
    href: "/projects",
    icon: FolderKanban,
    hidden: true,
    roles: ["owner", "member"],
  },
  {
    label: "Team",
    href: "/team",
    icon: UsersRound,
    roles: ["owner"],
  },
  {
    label: "Clients",
    href: "/clients",
    icon: Building2,
    hidden: true,
    roles: ["owner"],
  },
  {
    label: "Contact leads",
    href: "/leads",
    icon: Inbox,
    hidden: true,
    roles: ["owner"],
  },
  {
    label: "CMS",
    href: "/cms",
    icon: FilePenLine,
    hidden: true,
    roles: ["owner"],
    inProgress: true,
  },
];

export function AdminShell({
  viewer,
  sales,
  bell,
  chatCount,
  account,
  defaultSidebarOpen,
  defaultTheme,
  children,
}: {
  viewer: Viewer;
  sales: SalesAccess;
  bell: React.ReactNode;
  chatCount: React.ReactNode;
  account: React.ReactNode;
  defaultSidebarOpen: boolean;
  defaultTheme: Theme;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const allowed = (items: NavItem[]) =>
    items.filter((item) => !item.hidden && item.roles.includes(viewer.role));
  const salesItems = salesNav.filter((item) => sales[item.need]);
  const workspaceItems = allowed(workspaceNav);

  return (
    <TooltipProvider>
      <KeyFocus />
      <ShellFrame defaultTheme={defaultTheme} defaultOpen={defaultSidebarOpen}>
        <Sidebar
          collapsible="icon"
          className="border-r-0! group-data-[collapsible=icon]:[&_[data-sidebar=sidebar]]:overflow-hidden md:[&_[data-sidebar=sidebar]]:bg-transparent"
        >
          <SidebarHeader className="flex-row items-center gap-0.5 pt-3 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-1">
            <div className="min-w-0 flex-1 group-data-[collapsible=icon]:flex-none">
              {account}
            </div>
            <BellSpot place="sidebar">{bell}</BellSpot>
            <SidebarTrigger className="text-sidebar-foreground hover:text-sidebar-accent-foreground size-8 max-md:hidden" />
          </SidebarHeader>

          <SidebarContent>
            {workspaceItems.length ? (
              <SidebarGroup className="group-data-[collapsible=icon]:p-1">
                <SidebarGroupContent>
                  <SidebarMenu className="gap-0.5">
                    {workspaceItems.map((item) => (
                      <NavLink
                        key={item.href}
                        item={item}
                        badge={item.href === "/chat" ? chatCount : null}
                        pathname={pathname}
                      />
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ) : null}

            {salesItems.length ? (
              <>
                {workspaceItems.length ? (
                  <SidebarSeparator className="mx-4.5 my-1 h-px group-data-[collapsible=icon]:mx-1" />
                ) : null}
                <SidebarGroup
                  className={cn(
                    "group-data-[collapsible=icon]:p-1",
                    workspaceItems.length && "pt-0",
                  )}
                >
                  <SidebarGroupLabel className="text-sidebar-foreground h-7 px-2.5 text-xs font-normal">
                    Sales
                  </SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu className="gap-0.5">
                      {salesItems.map((item) => (
                        <NavLink
                          key={item.href}
                          item={item}
                          pathname={pathname}
                        />
                      ))}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              </>
            ) : null}
          </SidebarContent>

          <SidebarRail />
        </Sidebar>

        <SidebarInset className="text-foreground min-w-0 overflow-x-clip bg-transparent">
          <header className="bg-background/50 sticky top-0 z-30 flex h-12 items-center justify-between px-4 backdrop-blur-xl sm:px-6 md:hidden">
            <SidebarTrigger className="-ml-2 size-10 text-black/60 hover:text-black" />
            <BellSpot place="top">{bell}</BellSpot>
          </header>

          <div className="min-w-0 px-4 pt-2 pb-8 sm:px-6 sm:pb-10 md:pt-5 lg:px-8 xl:px-10">
            {children}
          </div>
        </SidebarInset>
      </ShellFrame>
    </TooltipProvider>
  );
}

function BellSpot({
  place,
  children,
}: {
  place: "sidebar" | "top";
  children: React.ReactNode;
}) {
  const { isMobile } = useSidebar();
  return isMobile === (place === "top") ? children : null;
}

function NavLink({
  item,
  pathname,
  badge,
}: {
  item: NavLinkItem;
  pathname: string;
  badge?: React.ReactNode;
}) {
  const active =
    pathname === item.href ||
    (!item.exact && pathname.startsWith(`${item.href}/`)) ||
    Boolean(item.also && pathname.startsWith(item.also));

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        size="lg"
        isActive={active}
        tooltip={item.label}
        className={SIDEBAR_ITEM}
      >
        <SidebarLink href={item.href}>
          <WaitIcon icon={item.icon} />
          <span className="group-data-[collapsible=icon]:hidden">
            {item.label}
          </span>
          {badge}
          {item.inProgress ? (
            <span
              title="In progress"
              className="bg-brand/40 ml-auto size-1.5 rounded-full group-data-[collapsible=icon]:hidden"
            />
          ) : null}
        </SidebarLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
