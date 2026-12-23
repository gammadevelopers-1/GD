"use client";

import { usePathname } from "next/navigation";
import {
  CalendarCog,
  CalendarDays,
  CircleGauge,
  ExternalLink,
  LockOpen,
} from "lucide-react";

import { WaitIcon } from "@/components/admin/link-wait";
import { KeyFocus } from "@/components/admin/key-focus";
import { SidebarLink } from "@/components/admin/sidebar-link";
import { ShellFrame } from "@/components/admin/theme-toggle";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SIDEBAR_ITEM, TONE_SOFT } from "@/lib/admin-ui";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const NAV = [
  { label: "Overview", href: "/super-admin", icon: CircleGauge },
  { label: "Meetings", href: "/super-admin/meetings", icon: CalendarDays },
  {
    label: "Calendar settings",
    href: "/super-admin/calendar",
    icon: CalendarCog,
  },
] as const;

export function SuperAdminShell({
  loginOff,
  defaultOpen,
  defaultTheme,
  children,
}: {
  loginOff: boolean;
  defaultOpen: boolean;
  defaultTheme: Theme;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <TooltipProvider>
      <KeyFocus />
      <ShellFrame defaultTheme={defaultTheme} defaultOpen={defaultOpen}>
        <Sidebar
          collapsible="icon"
          className="border-r-0! group-data-[collapsible=icon]:[&_[data-sidebar=sidebar]]:overflow-hidden md:[&_[data-sidebar=sidebar]]:bg-transparent"
        >
          <SidebarHeader className="flex-row items-center justify-between pt-3 pl-4.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-1">
            <span className="text-sidebar-accent-foreground text-[13px] font-semibold group-data-[collapsible=icon]:hidden">
              Super admin
            </span>
            <SidebarTrigger className="text-sidebar-foreground hover:text-sidebar-accent-foreground size-8 max-md:hidden" />
          </SidebarHeader>

          <SidebarContent>
            <SidebarGroup className="group-data-[collapsible=icon]:p-1">
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {NAV.map((item) => (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        size="lg"
                        tooltip={item.label}
                        isActive={pathname === item.href}
                        className={SIDEBAR_ITEM}
                      >
                        <SidebarLink href={item.href}>
                          <WaitIcon icon={item.icon} />
                          <span className="group-data-[collapsible=icon]:hidden">
                            {item.label}
                          </span>
                        </SidebarLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>

          <SidebarFooter className="pb-3 group-data-[collapsible=icon]:p-1">
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  size="lg"
                  tooltip="Open booking page"
                  className={SIDEBAR_ITEM}
                >
                  <a href="/book" target="_blank" rel="noreferrer">
                    <ExternalLink />
                    <span className="group-data-[collapsible=icon]:hidden">
                      Open booking page
                    </span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>

          <SidebarRail />
        </Sidebar>

        <SidebarInset className="text-foreground min-w-0 overflow-x-clip bg-transparent">
          <header className="bg-background/50 sticky top-0 z-30 flex h-12 items-center px-4 backdrop-blur-xl sm:px-6 md:hidden">
            <SidebarTrigger className="-ml-2 size-10 text-black/60 hover:text-black" />
          </header>
          <div className="min-w-0 px-4 pt-2 pb-8 text-[13px] sm:px-6 sm:pb-10 md:pt-5 lg:px-8 xl:px-10">
            {loginOff ? (
              <span
                className={cn(
                  "mb-4 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium",
                  TONE_SOFT.warning,
                )}
              >
                <LockOpen className="size-3.5" />
                Login is off
              </span>
            ) : null}
            {children}
          </div>
        </SidebarInset>
      </ShellFrame>
    </TooltipProvider>
  );
}
