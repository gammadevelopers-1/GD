"use client";

import { useTransition } from "react";
import { usePathname } from "next/navigation";
import { ChevronsUpDown, LogOut, Settings, UserRound } from "lucide-react";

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
import type { Viewer } from "@/data/auth";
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
  const active = /^\/(profile|settings)(\/|$)/.test(pathname);
  const small = state === "collapsed" && !isMobile;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              type="button"
              disabled={leaving}
              isActive={active}
              aria-label={`${shown}, account menu`}
              className={cn(
                "h-13 gap-2.5 rounded-xl px-2 transition-colors duration-150 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center",
                active
                  ? "bg-white! [--color-sidebar-accent-foreground:#17201b] [--color-sidebar-foreground:#5f6b65]"
                  : "data-[state=open]:bg-sidebar-accent",
              )}
            >
              <Face initials={viewer.initials} url={avatarUrl} />
              <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <span className="text-sidebar-accent-foreground block truncate text-sm leading-5 font-semibold">
                  {shown}
                </span>
                <span className="text-sidebar-foreground block truncate text-xs leading-4 font-normal">
                  {viewer.email}
                </span>
              </span>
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
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-xl p-1.5"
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
            <DropdownMenuItem asChild className={ITEM}>
              <SidebarLink href="/settings">
                <Settings />
                Settings
              </SidebarLink>
            </DropdownMenuItem>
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
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function Face({ initials, url }: { initials: string; url: string | null }) {
  return (
    <span className="bg-brand text-gd-panel-dark grid size-9 shrink-0 place-items-center overflow-hidden rounded-full text-[11px] font-semibold">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}
