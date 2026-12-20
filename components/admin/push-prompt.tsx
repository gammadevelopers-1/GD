"use client";

import { useEffect, useTransition } from "react";
import { Bell, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import {
  hidePushPrompt,
  startPush,
  turnPushOn,
  usePush,
} from "@/lib/hooks/use-push";
import { cn } from "@/lib/utils";

export function PushSetup({ pushKey }: { pushKey: string | null }) {
  useEffect(() => startPush(pushKey), [pushKey]);
  return null;
}

export function TurnOnPush({
  soft,
  className,
}: {
  soft?: boolean;
  className?: string;
}) {
  const [pending, start] = useTransition();

  return (
    <Button
      type="button"
      variant={soft ? "outline" : "admin-primary"}
      size={soft ? "lg" : "admin-sm"}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const state = await turnPushOn();
          if (state === "on") toast.success("Notifications are on");
          else if (state === "blocked")
            toast.error("This browser blocked notifications");
          else toast.error("Notifications are still off. Try again.");
        })
      }
      className={cn(
        soft ? "border-transparent bg-white shadow-xs" : "text-[13px]!",
        className,
      )}
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      Turn on
    </Button>
  );
}

export function PushPrompt({ place }: { place: "bell" | "page" }) {
  const { state, hidden } = usePush();
  if (state !== "off" && state !== "install") return null;
  if (place === "page" && hidden) return null;

  return (
    <div
      className={cn(
        "flex items-center gap-3",
        place === "bell"
          ? "border-b border-black/[0.07] px-3.5 py-2.5"
          : "bg-muted mb-3 rounded-2xl py-2.5 pr-2.5 pl-4 sm:pl-5",
      )}
    >
      <Bell className="text-gd-green-deep size-4 shrink-0" strokeWidth={1.7} />
      <p
        className={cn(
          "min-w-0 flex-1",
          place === "bell" ? "text-[13px] text-black/75" : "text-sm",
        )}
      >
        {state === "install"
          ? "Tap Share, then Add to Home Screen, to get notifications"
          : "Get notifications on this device"}
      </p>
      {state === "off" ? <TurnOnPush soft={place === "page"} /> : null}
      {place === "page" ? (
        <Button
          type="button"
          variant="admin-icon"
          size="icon-sm"
          aria-label="Hide"
          onClick={hidePushPrompt}
        >
          <X className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}
