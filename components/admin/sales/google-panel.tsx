"use client";

import Link from "next/link";
import { CalendarCheck, CalendarX2, Settings, Unplug } from "lucide-react";

import { disconnectGoogle } from "@/app/(admin)/sales/actions";
import { ConfirmAction } from "@/components/admin/projects/modal";
import { Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import type { SalesOptions } from "@/lib/sales/types";

export function GoogleGear({ options }: { options: SalesOptions }) {
  if (!options.google) return null;
  return (
    <Button
      asChild
      variant="admin-icon"
      size="none"
      className="size-9"
      title="Google Calendar settings"
    >
      <Link href="/settings?tab=google" aria-label="Google Calendar settings">
        <Settings className="size-4.5" />
      </Link>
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
      className={
        broken
          ? "mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-700/20 bg-red-600/[0.05] px-4 py-2.5 text-[13px] text-red-950"
          : "mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-700/20 bg-orange-500/[0.07] px-4 py-2.5 text-[13px] text-orange-950"
      }
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <CalendarX2
          className={
            broken
              ? "size-4 shrink-0 text-red-700"
              : "size-4 shrink-0 text-orange-700"
          }
        />
        <span className="min-w-0">
          {broken
            ? `Google Calendar stopped working. ${google?.lastError}`
            : "Google Calendar is not connected, so meetings get no Meet link and no invite."}
          {canSetUp ? null : ` Ask ${settings.host} to connect it.`}
        </span>
      </span>
      {canSetUp ? (
        <Button
          asChild
          variant="admin-cta"
          size="admin-sm"
          data-button-fill
          className="text-[12.5px]"
        >
          <a href="/api/sales/google/connect">
            <CalendarCheck className="size-3.5" />
            <span className="button-fill-fx__label">
              {broken ? "Connect again" : "Connect Google Calendar"}
            </span>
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
    <Card className="bg-gd-panel border-black/[0.07] py-0 shadow-none">
      <CardContent className="p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-mono text-[9px] tracking-[0.16em] text-black/35 uppercase">
            Google Calendar
          </h2>
          {google ? (
            google.lastError ? (
              <Pill tone="danger">Needs attention</Pill>
            ) : (
              <Pill tone="ok">Connected</Pill>
            )
          ) : (
            <Pill tone="warning">Not connected</Pill>
          )}
        </div>

        {result && result !== "connected" ? (
          <Problem className="mb-4">{CONNECT_MESSAGES[result]}</Problem>
        ) : null}

        {google ? (
          <div className="text-[13px] leading-6">
            <p className="font-semibold break-all">{google.email}</p>
            <p className="text-[12px] text-black/55 tabular-nums">
              {google.lastOkAt
                ? `Last checked ${formatShortDay(google.lastOkAt, settings.timezone)}, ${formatTime(google.lastOkAt, settings.timezone)}`
                : `Connected ${formatShortDay(google.connectedAt, settings.timezone)}`}
            </p>
            {google.lastError ? (
              <Problem className="mt-2">{google.lastError}</Problem>
            ) : null}
          </div>
        ) : (
          <p className="max-w-prose text-[13px] leading-6 text-black/70">
            {settings.host} signs in once with the Gmail account whose calendar
            takes the meetings. Meetings then show up there with a Meet link.
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-black/[0.07] pt-4">
          <Button
            asChild
            variant={
              google && !google.lastError ? "admin-secondary" : "admin-cta"
            }
            size="admin"
            data-button-fill={google && !google.lastError ? undefined : true}
            className="text-[13px]"
          >
            <a href={connect}>
              <CalendarCheck className="size-4" />
              <span className="button-fill-fx__label">
                {google ? "Connect again" : "Connect Google Calendar"}
              </span>
            </a>
          </Button>
          {google ? (
            <ConfirmAction
              label={
                <>
                  <Unplug className="size-3.5" />
                  Disconnect
                </>
              }
              confirmLabel="Disconnect"
              question="New meetings will no longer reach Google Calendar and busy times will not be checked. Events already there stay."
              pending={pending}
              className="focus-visible:ring-gd-green/40 h-9 gap-1.5 rounded-xl px-3 text-[13px]! font-medium! text-black/55 hover:bg-red-50 hover:text-red-700 focus-visible:ring-2"
              onConfirm={() =>
                save(() => disconnectGoogle(), {
                  notice: "Disconnected",
                  loud: true,
                })
              }
            />
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
