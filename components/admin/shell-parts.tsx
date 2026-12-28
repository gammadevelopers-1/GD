"use client";

import type { LucideIcon } from "lucide-react";

import { WaitIcon } from "@/components/admin/link-wait";
import { TopBack } from "@/components/admin/page-back";
import { SidebarLink } from "@/components/admin/sidebar-link";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { SIDEBAR_ITEM } from "@/lib/admin-ui";

// The sidebar and page frame of the team's dashboard and the client's.
export function SideBar({
  footer,
  children,
}: {
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Sidebar
      collapsible="icon"
      className="border-r-0! group-data-[collapsible=icon]:[&_[data-sidebar=sidebar]]:overflow-hidden md:[&_[data-sidebar=sidebar]]:bg-transparent"
    >
      <SidebarContent className="pt-2">{children}</SidebarContent>
      <SidebarFooter className="pb-3 group-data-[collapsible=icon]:p-1">
        {footer}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

export function MainNav({ children }: { children: React.ReactNode }) {
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:p-1">
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">{children}</SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function NavLink({
  href,
  label,
  icon,
  active,
  count,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  count?: React.ReactNode;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        size="lg"
        isActive={active}
        tooltip={label}
        className={SIDEBAR_ITEM}
      >
        <SidebarLink href={href}>
          <WaitIcon icon={icon} />
          <span className="group-data-[collapsible=icon]:hidden">{label}</span>
          {count}
        </SidebarLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

// With the sidebar closed the page uses the room it leaves.
export function PageFrame({
  light,
  start,
  icons,
  children,
}: {
  light?: React.ReactNode;
  start: React.ReactNode;
  icons: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <SidebarInset className="text-foreground min-w-0 overflow-x-clip bg-transparent [--side:1rem] sm:[--side:1.5rem] lg:[--side:2rem] lg:peer-data-[state=collapsed]:[--container-6xl:100rem] lg:peer-data-[state=collapsed]:[--side:1.25rem] xl:[--side:2.5rem]">
      <header className="sticky top-(--notice) z-30 flex h-14 items-center gap-2 px-(--side) backdrop-blur-xl transition-[padding] duration-200 ease-linear">
        <span className="relative -ml-2 shrink-0">
          <SidebarTrigger className="size-10 text-black/60 hover:text-black md:size-8" />
          {light}
        </span>
        <TopBack />
        {start}
        <div className="-mr-2 ml-auto flex shrink-0 items-center md:mr-0 md:gap-1.5">
          {icons}
        </div>
      </header>
      <div className="min-w-0 px-(--side) pt-2 pb-8 transition-[padding] duration-200 ease-linear sm:pb-10 md:pt-3">
        {children}
      </div>
    </SidebarInset>
  );
}
