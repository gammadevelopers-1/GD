"use client";

import { CalendarCheck, CalendarX2, Settings, Unplug } from "lucide-react";

import { disconnectGoogle } from "@/app/(admin)/sales/actions";
import { Problem, ToneBadge, Panel } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { HoverLink, WaitIcon } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/admin/sales/controls";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import type { SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function GoogleGear({ options }: { options: SalesOptions }) {
  if (!options.google) return null;
  return (
    <Button
      asChild
      variant="ghost"
      size="icon-sm"
      className="size-9"
      title="Google Calendar settings"
    >
      <HoverLink
        href="/settings?tab=google"
        aria-label="Google Calendar settings"
        mark={false}
      >
        <WaitIcon icon={Settings} className="size-4.5" />
      </HoverLink>
    </Button>
  );
}

export function GoogleBar({
  options,
  canSetUp,
}: {
  options: SalesOptions;
  canSetUp: boolean;
}) {
  const { google, settings } = options;
  if (google && !google.lastError) return null;
  const broken = Boolean(google);

  return (
    <div
      role="status"
      className={cn(
        "mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl py-2.5 pr-2.5 pl-4 text-sm",
        broken ? "bg-[#fdeceb] text-red-800" : "bg-muted",
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <CalendarX2 className="size-4 shrink-0" />
        <span className="min-w-0">
          {broken
            ? "Google Calendar stopped working."
            : "Google Calendar is not connected."}
          {canSetUp ? null : ` Ask ${settings.host} to connect it.`}
        </span>
      </span>
      {canSetUp ? (
        <Button asChild variant="outline">
          <a href="/api/sales/google/connect">
            <CalendarCheck data-icon="inline-start" />
            {broken ? "Connect again" : "Connect Google Calendar"}
          </a>
        </Button>
      ) : null}
    </div>
  );
}

export function GoogleSettings({
  options,
  result,
}: {
  options: SalesOptions;
  result: ConnectMessage | null;
}) {
  const { google, settings } = options;
  const { pending, save } = useSave();
  const connect = "/api/sales/google/connect?from=settings";

  return (
    <Panel
      title="Google Calendar"
      action={
        google ? (
          google.lastError ? (
            <ToneBadge tone="danger">Needs attention</ToneBadge>
          ) : (
            <ToneBadge tone="ok">Connected</ToneBadge>
          )
        ) : (
          <ToneBadge tone="warning">Not connected</ToneBadge>
        )
      }
    >
      {result && result !== "connected" ? (
        <Problem className="mb-4">{CONNECT_MESSAGES[result]}</Problem>
      ) : null}

      {google ? (
        <div className="text-sm leading-6">
          <p className="font-semibold break-all">{google.email}</p>
          <p className="text-muted-foreground text-xs tabular-nums">
            {google.lastOkAt
              ? `Last checked ${formatShortDay(google.lastOkAt, settings.timezone)}, ${formatTime(google.lastOkAt, settings.timezone)}`
              : `Connected ${formatShortDay(google.connectedAt, settings.timezone)}`}
          </p>
          {google.lastError ? (
            <Problem className="mt-2">{google.lastError}</Problem>
          ) : null}
        </div>
      ) : null}

      <div
        className={cn("flex flex-wrap gap-2", google && "mt-5 border-t pt-4")}
      >
        <Button
          asChild
          variant={google && !google.lastError ? "outline" : "default"}
          size="lg"
        >
          <a href={connect}>
            <CalendarCheck data-icon="inline-start" />
            {google ? "Connect again" : "Connect Google Calendar"}
          </a>
        </Button>
        {google ? (
          <ConfirmButton
            variant="ghost"
            size="lg"
            question="Disconnect Google Calendar?"
            confirm="Disconnect"
            pending={pending}
            onConfirm={() =>
              save(() => disconnectGoogle(), {
                notice: "Disconnected",
                loud: true,
              })
            }
          >
            <Unplug data-icon="inline-start" />
            Disconnect
          </ConfirmButton>
        ) : null}
      </div>
    </Panel>
  );
}
