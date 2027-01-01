"use client";

import { useTransition } from "react";
import { usePathname } from "next/navigation";
import {
  ChevronsUpDown,
  History,
  LogOut,
  Settings,
  UserRound,
} from "lucide-react";

import { logout } from "@/app/(auth)/login/actions";
import { SidebarLink } from "@/components/admin/sidebar-link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Viewer } from "@/data/auth";
import { SIDEBAR_ITEM } from "@/lib/admin-ui";
import { canSee, isTabPath, TABS } from "@/lib/team/tabs";
import { cn } from "@/lib/utils";

const ITEM =
  "text-foreground focus:text-foreground h-9 gap-3 rounded-lg px-2.5 text-sm max-md:h-11 [&_svg]:size-4 [&_svg]:text-muted-foreground focus:[&_svg]:text-foreground";

export function AccountMenu({
  viewer,
  avatarUrl,
}: {
  viewer: Viewer;
  avatarUrl: string | null;
}) {
  const pathname = usePathname();
  const { isMobile, state } = useSidebar();
  const [leaving, leave] = useTransition();
  const shown = viewer.displayName ?? viewer.fullName;
  const tabs = TABS.filter((tab) => tab.inAccount && canSee(viewer, tab.key));
  const active =
    /^\/(profile|activity)(\/|$)/.test(pathname) ||
    tabs.some((tab) => isTabPath(tab, pathname));
  const inSettings = /^\/settings(\/|$)/.test(pathname);
  const small = state === "collapsed" && !isMobile;

  return (
    <SidebarMenu>
      {small ? (
        <SidebarMenuItem>
          <SidebarMenuButton
            asChild
            size="lg"
            isActive={inSettings}
            tooltip="Settings"
            className={SIDEBAR_ITEM}
          >
            <SidebarLink href="/settings" aria-label="Settings">
              <Settings />
            </SidebarLink>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ) : null}
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              type="button"
              disabled={leaving}
              isActive={active}
              aria-label={`${shown}, account menu`}
              className="data-[state=open]:bg-sidebar-accent h-11 gap-2.5 rounded-lg px-2 transition-colors duration-150 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center"
            >
              <Face initials={viewer.initials} url={avatarUrl} />
              <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <span className="text-sidebar-accent-foreground block truncate text-[13px] leading-4.5 font-semibold">
                  {shown}
                </span>
                <span className="text-sidebar-foreground block truncate text-[11px] leading-4 font-normal">
                  {viewer.email}
                </span>
              </span>
              <span className="size-8 shrink-0 group-data-[collapsible=icon]:hidden" />
              {leaving ? (
                <Spinner className="group-data-[collapsible=icon]:hidden" />
              ) : (
                <ChevronsUpDown className="group-data-[collapsible=icon]:hidden" />
              )}
            </SidebarMenuButton>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            side={small ? "right" : "top"}
            align={small ? "end" : "start"}
            sideOffset={8}
            className="w-56 rounded-xl p-1.5"
          >
            {small ? (
              <>
                <div className="px-2 py-1.5">
                  <p className="text-foreground truncate text-sm leading-5 font-semibold">
                    {shown}
                  </p>
                  <p className="text-muted-foreground truncate text-xs leading-4">
                    {viewer.email}
                  </p>
                </div>
                <DropdownMenuSeparator />
              </>
            ) : null}
            <DropdownMenuItem asChild className={ITEM}>
              <SidebarLink href="/profile">
                <UserRound />
                Profile
              </SidebarLink>
            </DropdownMenuItem>
            {tabs.map(({ key, href, label, icon: Icon }) => (
              <DropdownMenuItem key={key} asChild className={ITEM}>
                <SidebarLink href={href}>
                  <Icon />
                  {label}
                </SidebarLink>
              </DropdownMenuItem>
            ))}
            {viewer.superAdmin ? (
              <DropdownMenuItem asChild className={ITEM}>
                <SidebarLink href="/activity">
                  <History />
                  Activity log
                </SidebarLink>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={ITEM}
              onSelect={() => leave(() => logout())}
            >
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {small ? null : (
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarLink
                href="/settings"
                aria-label="Settings"
                aria-current={inSettings ? "page" : undefined}
                className={cn(
                  "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground absolute top-1.5 right-8 z-20 grid size-8 place-items-center rounded-lg transition-colors duration-150",
                  inSettings &&
                    "bg-gd-green/14 text-gd-green-ink hover:bg-gd-green/20 hover:text-gd-green-ink",
                )}
              >
                <Settings className="size-4" />
              </SidebarLink>
            </TooltipTrigger>
            <TooltipContent>Settings</TooltipContent>
          </Tooltip>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function Face({ initials, url }: { initials: string; url: string | null }) {
  return (
    <span className="bg-brand text-gd-ink grid size-7 shrink-0 place-items-center overflow-hidden rounded-full text-[10px] font-semibold">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}
