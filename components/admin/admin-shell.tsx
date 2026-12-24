"use client";

import { useMemo, useState } from "react";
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
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Viewer } from "@/data/auth";
import { SIDEBAR_ITEM } from "@/lib/admin-ui";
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
  chat,
  counts,
  account,
  defaultSidebarOpen,
  defaultSalesOpen,
  defaultTheme,
  children,
}: {
  viewer: Viewer;
  bell: React.ReactNode;
  chat: React.ReactNode;
  // Numbers next to a tab, by its key.
  counts: Record<string, React.ReactNode>;
  account: React.ReactNode;
  defaultSidebarOpen: boolean;
  defaultSalesOpen: boolean;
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
  const sales = mine.filter((tab) => tab.group === "Sales");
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
        <Sidebar
          collapsible="icon"
          className="border-r-0! group-data-[collapsible=icon]:[&_[data-sidebar=sidebar]]:overflow-hidden md:[&_[data-sidebar=sidebar]]:bg-transparent"
        >
          <SidebarContent className="pt-2">
            <SidebarGroup className="group-data-[collapsible=icon]:p-1">
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {main.map((tab) => (
                    <NavLink
                      key={tab.key}
                      tab={tab}
                      pathname={pathname}
                      count={counts[tab.key]}
                    />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            {sales.length ? (
              <>
                <SidebarSeparator className="mx-4.5 my-1 h-px group-data-[collapsible=icon]:mx-1" />
                <SalesGroup defaultOpen={defaultSalesOpen}>
                  {sales.map((tab) => (
                    <NavLink key={tab.key} tab={tab} pathname={pathname} />
                  ))}
                </SalesGroup>
              </>
            ) : null}
          </SidebarContent>

          <SidebarFooter className="pb-3 group-data-[collapsible=icon]:p-1">
            <DownloadApp />
            {account}
          </SidebarFooter>

          <SidebarRail />
        </Sidebar>

        <SidebarInset className="text-foreground min-w-0 overflow-x-clip bg-transparent">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 px-4 backdrop-blur-xl sm:px-6 lg:px-8 xl:px-10">
            <SidebarTrigger className="-ml-2 size-10 shrink-0 text-black/60 hover:text-black md:size-8" />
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

          <div className="min-w-0 px-4 pt-2 pb-8 sm:px-6 sm:pb-10 md:pt-3 lg:px-8 xl:px-10">
            <CanChangeProvider value={access}>{children}</CanChangeProvider>
          </div>
        </SidebarInset>
      </ShellFrame>
    </TooltipProvider>
  );
}

function SalesGroup({
  defaultOpen,
  children,
}: {
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        document.cookie = `sales_nav=${next ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`;
      }}
    >
      <SidebarGroup className="pt-0 group-data-[collapsible=icon]:p-1">
        <SidebarGroupLabel
          asChild
          className="text-sidebar-foreground hover:bg-sidebar-accent h-8 px-2.5 text-xs font-normal group-data-[collapsible=icon]:hidden max-md:h-10"
        >
          <CollapsibleTrigger>
            Sales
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
