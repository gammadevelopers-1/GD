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

export function TurnOnPush({ className }: { className?: string }) {
  const [pending, start] = useTransition();

  return (
    <Button
      type="button"
      variant="admin-primary"
      size="admin-sm"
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
      className={cn("text-[13px]!", className)}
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
          : "border-gd-green-edge/35 bg-brand/[0.06] mb-4 rounded-[20px] border px-4 py-3 sm:px-5",
      )}
    >
      <Bell className="text-gd-green-deep size-4 shrink-0" strokeWidth={1.7} />
      <p className="min-w-0 flex-1 text-[13px] text-black/75">
        {state === "install"
          ? "Tap Share, then Add to Home Screen, to get notifications"
          : "Get notifications on this device"}
      </p>
      {state === "off" ? <TurnOnPush /> : null}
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
