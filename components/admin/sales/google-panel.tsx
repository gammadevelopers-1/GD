"use client";

import { CalendarCheck, Unplug } from "lucide-react";

import { disconnectGoogle } from "@/app/(admin)/sales/actions";
import { ConfirmAction } from "@/components/admin/projects/modal";
import { Panel, Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import { CONNECT_MESSAGES, type ConnectMessage } from "@/lib/sales/connect";
import type { SalesOptions } from "@/lib/sales/types";

export function GooglePanel({
  options,
  result,
}: {
  options: SalesOptions;
  result: ConnectMessage | null;
}) {
  const { google, settings } = options;
  const { pending, save } = useSave();
  const bad = result && result !== "connected";
  return (
    <Panel
      title="Google Calendar"
      action={
        google ? (
          google.lastError ? (
            <Pill tone="danger">Needs attention</Pill>
          ) : (
            <Pill tone="ok">Connected</Pill>
          )
        ) : (
          <Pill tone="warning">Not connected</Pill>
        )
      }
      className="mb-4"
    >
      {bad ? (
        <Problem className="mb-3">{CONNECT_MESSAGES[result]}</Problem>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 text-[13px] leading-6 text-black/70">
          {google ? (
            <>
              <p className="font-semibold break-all text-black/85">
                {google.email}
              </p>
              <p className="text-[12px] text-black/55 tabular-nums">
                {google.lastOkAt
                  ? `Last checked ${formatShortDay(google.lastOkAt, settings.timezone)}, ${formatTime(google.lastOkAt, settings.timezone)}`
                  : `Connected ${formatShortDay(google.connectedAt, settings.timezone)}`}
              </p>
              {google.lastError ? (
                <Problem className="mt-1.5">{google.lastError}</Problem>
              ) : null}
            </>
          ) : (
            <p>
              {settings.host} signs in once with Gmail. Meetings then show up in
              that calendar with a Meet link.
            </p>
          )}
        </div>
        <div className="flex gap-2">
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
              className="focus-visible:ring-gd-green/40 h-10 gap-2 rounded-xl border border-black/[0.1] bg-white px-4 text-[13px]! font-medium! text-black/65 hover:border-black/25 hover:text-black focus-visible:ring-2"
              onConfirm={() =>
                save(() => disconnectGoogle(), {
                  notice: "Disconnected",
                  loud: true,
                })
              }
            />
          ) : null}
          <Button
            asChild
            variant={
              google && !google.lastError ? "admin-secondary" : "admin-cta"
            }
            size="admin-lg"
            data-button-fill={google && !google.lastError ? undefined : true}
            className="text-[13px]"
          >
            <a href="/api/sales/google/connect">
              <CalendarCheck className="size-4" />
              <span className="button-fill-fx__label">
                {google ? "Connect again" : "Connect Google Calendar"}
              </span>
            </a>
          </Button>
        </div>
      </div>
    </Panel>
  );
}
