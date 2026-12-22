"use client";

import { useState } from "react";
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
import { ThemeToggle } from "@/components/admin/theme-toggle";
import type { Theme } from "@/lib/theme";
import { BrandLogo } from "@/components/common/brand-logo";
import { Mark } from "@/components/layout/mark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AppRole, Viewer } from "@/data/auth";
import { SIDEBAR_ITEM } from "@/lib/admin-ui";
import type { SalesAccess } from "@/lib/sales/types";
import { SALES_HOME } from "@/lib/sales/stages";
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
  const [theme, setTheme] = useState(defaultTheme);
  const allowed = (items: NavItem[]) =>
    items.filter((item) => !item.hidden && item.roles.includes(viewer.role));
  const salesItems = salesNav.filter((item) => sales[item.need]);
  const workspaceItems = allowed(workspaceNav);

  return (
    <TooltipProvider>
      <KeyFocus />
      <SidebarProvider
        defaultOpen={defaultSidebarOpen}
        data-theme={theme}
        className="admin-shell bg-background"
        style={{ "--sidebar-width": "15rem" } as React.CSSProperties}
      >
        <Sidebar
          collapsible="icon"
          className="group-data-[collapsible=icon]:[&_[data-sidebar=sidebar]]:overflow-hidden"
        >
          <SidebarHeader className="h-14 justify-center group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:p-1">
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  size="lg"
                  tooltip="Gamma Developers"
                  className="h-10 rounded-xl px-3 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0! hover:bg-transparent active:bg-transparent"
                >
                  <SidebarLink href={sales.use ? SALES_HOME : "/dashboard"}>
                    {/* The wordmark is 5.6:1, so the collapsed icon rail keeps
                        the square badge instead. Visibility is on the wrapper:
                        Mark composes its class with a template string, not cn(),
                        so passing it `hidden` would race its own `grid`. */}
                    <span className="hidden group-data-[collapsible=icon]:block">
                      <Mark className="size-8 rounded-[9px]" />
                    </span>
                    <BrandLogo
                      tone="light"
                      className="h-[19px] group-data-[collapsible=icon]:hidden"
                    />
                  </SidebarLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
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
                  <SidebarSeparator className="mx-3 my-1 h-px group-data-[collapsible=icon]:mx-1" />
                ) : null}
                <SidebarGroup
                  className={cn(
                    "group-data-[collapsible=icon]:p-1",
                    workspaceItems.length && "pt-0",
                  )}
                >
                  <SidebarGroupLabel className="text-sidebar-foreground px-3 text-[13px] font-normal">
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

          <SidebarFooter className="pb-3 group-data-[collapsible=icon]:p-1">
            {account}
          </SidebarFooter>

          <SidebarRail />
        </Sidebar>

        <SidebarInset className="text-foreground min-w-0 overflow-x-clip">
          <header className="bg-background/80 sticky top-0 z-30 backdrop-blur-xl">
            <div className="flex h-14 items-center gap-3 px-4 sm:px-6 lg:px-8 xl:px-10">
              <SidebarTrigger className="-ml-1 text-black/60 hover:text-black" />

              <div className="ml-auto flex items-center gap-1">
                <ThemeToggle theme={theme} onChange={setTheme} />
                {bell}
              </div>
            </div>
          </header>

          <div className="min-w-0 px-4 pt-2 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pt-3 xl:px-10">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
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
