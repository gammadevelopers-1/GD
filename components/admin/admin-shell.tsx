"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  CalendarDays,
  CircleGauge,
  FilePenLine,
  FolderKanban,
  Inbox,
  KanbanSquare,
  ListTodo,
  LogOut,
  Megaphone,
  Settings,
  UserRound,
  UsersRound,
} from "lucide-react";
import { BrandLogo } from "@/components/common/brand-logo";
import { Mark } from "@/components/layout/mark";
import { logout } from "@/app/(auth)/login/actions";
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
  { label: "Today", href: "/sales", icon: ListTodo, need: "use", exact: true },
];

const workspaceNav: NavItem[] = [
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
    hidden: true,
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

const accountNav: NavItem[] = [
  {
    label: "Profile",
    href: "/profile",
    icon: UserRound,
    roles: ["owner", "member", "finance"],
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    roles: ["owner", "member", "finance"],
  },
];

export function AdminShell({
  viewer,
  sales,
  bell,
  account,
  defaultSidebarOpen,
  children,
}: {
  viewer: Viewer;
  sales: SalesAccess;
  bell: React.ReactNode;
  account: React.ReactNode;
  defaultSidebarOpen: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const allowed = (items: NavItem[]) =>
    items.filter((item) => !item.hidden && item.roles.includes(viewer.role));
  const salesItems = salesNav.filter((item) => sales[item.need]);
  const workspaceItems = allowed(workspaceNav);

  return (
    <TooltipProvider>
      <SidebarProvider
        defaultOpen={defaultSidebarOpen}
        className="admin-shell bg-background"
        style={{ "--sidebar-width": "17rem" } as React.CSSProperties}
      >
        <Sidebar
          collapsible="icon"
          className="group-data-[collapsible=icon]:[&_[data-sidebar=sidebar]]:overflow-hidden"
        >
          <SidebarHeader className="group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:p-1">
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  size="lg"
                  tooltip="Gamma Developers"
                  className="group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0!"
                >
                  <Link href={sales.use ? SALES_HOME : "/dashboard"}>
                    {/* The wordmark is 5.6:1, so the collapsed icon rail keeps
                        the square badge instead. Visibility is on the wrapper:
                        Mark composes its class with a template string, not cn(),
                        so passing it `hidden` would race its own `grid`. */}
                    <span className="hidden group-data-[collapsible=icon]:block">
                      <Mark className="size-8 rounded-[9px] border border-white/10" />
                    </span>
                    <BrandLogo
                      tone="light"
                      className="h-[21px] group-data-[collapsible=icon]:hidden"
                    />
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>

          <SidebarContent>
            {workspaceItems.length ? (
              <SidebarGroup className="group-data-[collapsible=icon]:p-1">
                <SidebarGroupContent>
                  <SidebarMenu className="gap-1.5">
                    {workspaceItems.map((item) => (
                      <NavLink
                        key={item.href}
                        item={item}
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
                  <SidebarGroupLabel className="text-sidebar-foreground/50 px-3 font-mono text-[10px] tracking-[0.16em] uppercase">
                    Sales
                  </SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu className="gap-1.5">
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

            <SidebarSeparator className="mx-3 my-1 h-px group-data-[collapsible=icon]:mx-1" />

            <SidebarGroup className="pt-0 group-data-[collapsible=icon]:p-1">
              <SidebarGroupContent>
                <SidebarMenu className="gap-1.5">
                  {allowed(accountNav).map((item) => (
                    <NavLink key={item.href} item={item} pathname={pathname} />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>

          <SidebarFooter className="group-data-[collapsible=icon]:p-1">
            <SidebarMenu>
              <SidebarMenuItem>
                <form action={logout}>
                  <SidebarMenuButton
                    size="lg"
                    tooltip="Sign out"
                    className="text-sidebar-foreground/70 hover:text-sidebar-foreground gap-3 px-3 text-[13.5px] font-medium group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0! [&_svg]:size-[18px]"
                  >
                    <LogOut />
                    <span className="group-data-[collapsible=icon]:hidden">
                      Sign out
                    </span>
                  </SidebarMenuButton>
                </form>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>

          <SidebarRail />
        </Sidebar>

        <SidebarInset className="text-foreground min-w-0 overflow-x-clip">
          <header className="sticky top-0 z-30 bg-[#eef0e9]/80 backdrop-blur-xl">
            <div className="flex h-14 items-center gap-3 px-4 sm:px-6 lg:px-8 xl:px-10">
              <SidebarTrigger className="-ml-1 text-black/60 hover:text-black" />

              <div className="ml-auto flex items-center gap-2">
                {bell}
                {account}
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

function NavLink({ item, pathname }: { item: NavLinkItem; pathname: string }) {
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
        className="data-active:bg-brand/10 data-active:text-brand data-active:hover:bg-brand/16 data-active:hover:text-brand gap-3 px-3 text-[13.5px] font-medium transition-colors duration-150 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0! data-active:font-semibold [&_svg]:size-[18px]"
      >
        <Link href={item.href}>
          <item.icon />
          <span className="group-data-[collapsible=icon]:hidden">
            {item.label}
          </span>
          {item.inProgress ? (
            <span
              title="In progress"
              className="bg-brand/40 ml-auto size-1.5 rounded-full group-data-[collapsible=icon]:hidden"
            />
          ) : null}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
