"use client";

import Link from "next/link";

import { useSidebar } from "@/components/ui/sidebar";

export function SidebarLink({
  onClick,
  ...props
}: React.ComponentProps<typeof Link>) {
  const { setOpenMobile } = useSidebar();
  return (
    <Link
      {...props}
      onClick={(event) => {
        onClick?.(event);
        setOpenMobile(false);
      }}
    />
  );
}
