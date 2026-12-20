"use client";

import Link, { useLinkStatus } from "next/link";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";

import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function WaitIcon({
  icon: Icon,
  ...props
}: { icon: LucideIcon } & React.ComponentProps<"svg">) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner {...props} /> : <Icon {...props} />;
}

function WaitMark() {
  const { pending } = useLinkStatus();
  return pending ? (
    <Spinner className="ml-1.5 inline-block size-3.5 align-[-2px]" />
  ) : null;
}

export function HoverLink({
  className,
  children,
  mark = true,
  ...props
}: Omit<React.ComponentProps<typeof Link>, "prefetch"> & { mark?: boolean }) {
  const [near, setNear] = useState(false);
  const wake = () => setNear(true);
  return (
    <Link
      {...props}
      prefetch={near ? null : false}
      onPointerEnter={wake}
      onTouchStart={wake}
      onFocus={wake}
      className={cn(className)}
    >
      {children}
      {mark ? <WaitMark /> : null}
    </Link>
  );
}
