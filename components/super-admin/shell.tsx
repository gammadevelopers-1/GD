"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarCog,
  CalendarDays,
  CircleGauge,
  ExternalLink,
  LockOpen,
} from "lucide-react";

import { BrandLogo } from "@/components/common/brand-logo";
import { Mark } from "@/components/layout/mark";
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
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TONE_SOFT } from "@/lib/admin-ui";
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

const ITEM =
  "data-active:bg-brand/10 data-active:text-brand data-active:hover:bg-brand/16 data-active:hover:text-brand gap-3 px-3 text-[13.5px] font-medium transition-colors duration-150 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0! data-active:font-semibold [&_svg]:size-[18px]";

export function SuperAdminShell({
  loginOff,
  defaultOpen,
  children,
}: {
  loginOff: boolean;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <TooltipProvider>
      <SidebarProvider
        defaultOpen={defaultOpen}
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
                  tooltip="Super admin"
                  className="group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0!"
                >
                  <Link href="/super-admin">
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
            <SidebarGroup className="group-data-[collapsible=icon]:p-1">
              <SidebarGroupContent>
                <SidebarMenu className="gap-1.5">
                  {NAV.map((item) => (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        size="lg"
                        tooltip={item.label}
                        isActive={pathname === item.href}
                        className={ITEM}
                      >
                        <Link href={item.href}>
                          <item.icon />
                          <span className="group-data-[collapsible=icon]:hidden">
                            {item.label}
                          </span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>

          <SidebarFooter className="group-data-[collapsible=icon]:p-1">
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  size="lg"
                  tooltip="Open booking page"
                  className={ITEM}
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

        <SidebarInset className="text-foreground min-w-0 overflow-x-clip">
          <header className="sticky top-0 z-30 bg-[#eef0e9]/80 backdrop-blur-xl">
            <div className="flex h-14 items-center gap-3 px-4 sm:px-6 lg:px-8 xl:px-10">
              <SidebarTrigger className="-ml-1 text-black/60 hover:text-black" />
              {loginOff ? (
                <span
                  className={cn(
                    "ml-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium",
                    TONE_SOFT.warning,
                  )}
                >
                  <LockOpen className="size-3.5" />
                  Login is off
                </span>
              ) : null}
            </div>
          </header>
          <div className="min-w-0 px-4 pt-2 pb-8 text-[13px] sm:px-6 sm:pb-10 lg:px-8 lg:pt-3 xl:px-10">
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
