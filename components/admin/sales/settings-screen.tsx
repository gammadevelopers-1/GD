"use client";

import { useOptimistic, useState } from "react";

import { saveSettings, setSalesAccess } from "@/app/(admin)/sales/actions";
import {
  Panel,
  Problem,
  SalesHeading,
  SubmitButton,
  ToneBadge,
} from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Choose,
  FormField,
  TimePicker,
} from "@/components/admin/sales/controls";
import { Label } from "@/components/ui/label";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import type { SettingsTab } from "@/lib/sales/connect";
import type { AccessRow, SalesOptions, SalesSettings } from "@/lib/sales/types";

export function SettingsScreen({
  options,
  access,
  tab,
  now,
}: {
  options: SalesOptions;
  access: AccessRow[] | null;
  tab: SettingsTab;
  now: number;
}) {
  return (
    <div className="mx-auto max-w-6xl">
      <SalesHeading title="Sales settings" />
      <Tabs
        defaultValue={tab}
        onValueChange={(next) =>
          window.history.replaceState(null, "", `/sales/settings?tab=${next}`)
        }
        className="max-w-3xl flex-col gap-5"
      >
        <TabsList
          aria-label="Sales settings"
          className="bg-secondary group-data-horizontal/tabs:h-9"
        >
          <TabsTrigger value="reminders" className="px-3">
            Reminders
          </TabsTrigger>
          {access ? (
            <TabsTrigger value="access" className="px-3">
              Who has access
            </TabsTrigger>
          ) : null}
        </TabsList>
        <TabsContent value="reminders">
          <Reminders options={options} now={now} />
        </TabsContent>
        {access ? (
          <TabsContent value="access">
            <Access rows={access} />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

function useSettings(options: SalesOptions) {
  const [value, setValue] = useState<SalesSettings>(options.settings);
  const saving = useSave();
  return {
    ...saving,
    value,
    set: (change: Partial<SalesSettings>) =>
      setValue((before) => ({ ...before, ...change })),
    submit: (only: (keyof SalesSettings)[]) => (event: React.FormEvent) => {
      event.preventDefault();
      const changed = Object.fromEntries(only.map((key) => [key, value[key]]));
      saving.save(() => saveSettings({ ...options.settings, ...changed }), {
        notice: "Settings saved",
      });
    },
  };
}

const counted = (
  values: number[],
  current: number,
  text: (n: number) => string,
) =>
  [...new Set([...values, current])]
    .sort((a, b) => a - b)
    .map((value) => ({ value: String(value), label: text(value) }));

const minutes = (value: number) =>
  value % 60 === 0
    ? `${value / 60} ${value === 60 ? "hour" : "hours"}`
    : `${value} minutes`;

function Reminders({ options, now }: { options: SalesOptions; now: number }) {
  const { value, set, submit, pending, problem } = useSettings(options);
  const { jobsRanAt, timezone } = options.settings;
  const fresh =
    jobsRanAt !== null && now - new Date(jobsRanAt).getTime() < 30 * 60_000;
  return (
    <Panel
      soft
      title="Reminders"
      action={
        fresh ? (
          <ToneBadge tone="ok">Running</ToneBadge>
        ) : (
          <ToneBadge tone="warning">Not running</ToneBadge>
        )
      }
    >
      <form
        className="space-y-4"
        onSubmit={submit([
          "remindMinutes",
          "digestTime",
          "messageGapDays",
          "maxMessages",
        ])}
      >
        {fresh ? null : (
          <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm">
            {jobsRanAt
              ? `Last ran ${formatShortDay(jobsRanAt, timezone)}, ${formatTime(jobsRanAt, timezone)}.`
              : "Reminders have never run."}{" "}
            Run supabase/sales-reminder-cron.sql on the database to start them.
          </p>
        )}
        <div className="grid gap-3.5 sm:grid-cols-2">
          <FormField label="Remind about a meeting">
            <Choose
              className="bg-white"
              label="Remind about a meeting"
              value={String(value.remindMinutes)}
              onChange={(next) => set({ remindMinutes: Number(next) })}
              options={counted(
                [15, 30, 60, 120, 180, 1440],
                value.remindMinutes,
                (item) => `${item === 1440 ? "1 day" : minutes(item)} before`,
              )}
            />
          </FormField>
          <FormField label="Daily email with what is due">
            <TimePicker
              label="Daily email time"
              value={value.digestTime}
              onChange={(digestTime) => set({ digestTime })}
            />
          </FormField>
          <FormField label="Days between LinkedIn messages">
            <Choose
              className="bg-white"
              label="Days between LinkedIn messages"
              value={String(value.messageGapDays)}
              onChange={(next) => set({ messageGapDays: Number(next) })}
              options={counted(
                [1, 2, 3, 4, 5, 7, 10, 14],
                value.messageGapDays,
                (item) => `${item} ${item === 1 ? "day" : "days"}`,
              )}
            />
          </FormField>
          <FormField label="Messages per lead">
            <Choose
              className="bg-white"
              label="Messages per lead"
              value={String(value.maxMessages)}
              onChange={(next) => set({ maxMessages: Number(next) })}
              options={counted(
                [1, 2, 3, 4, 5, 6, 8],
                value.maxMessages,
                String,
              )}
            />
          </FormField>
        </div>
        {problem ? <Problem>{problem.message}</Problem> : null}
        <div className="flex justify-end">
          <SubmitButton pending={pending}>Save</SubmitButton>
        </div>
      </form>
    </Panel>
  );
}

function Access({ rows }: { rows: AccessRow[] }) {
  return (
    <Panel soft title="Who has access">
      <ul className="divide-border -my-1 divide-y">
        {rows.map((row) => (
          <AccessLine key={row.id} row={row} />
        ))}
      </ul>
    </Panel>
  );
}

const RIGHTS = [
  ["use", "Sales"],
  ["setup", "Import and settings"],
  ["review", "Dashboard"],
] as const;

function AccessLine({ row }: { row: AccessRow }) {
  const { pending, save } = useSave();
  const [rights, show] = useOptimistic({
    use: row.use,
    setup: row.setup,
    review: row.review,
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{row.name}</p>
        {row.jobTitle ? (
          <p className="text-muted-foreground truncate text-xs">
            {row.jobTitle}
          </p>
        ) : null}
      </div>
      {row.owner ? (
        <span className="text-muted-foreground text-sm">
          Super Admin, sees all
        </span>
      ) : (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {RIGHTS.map(([key, label]) =>
            key === "use" || rights.use ? (
              <Label key={key} className="font-normal">
                <Switch
                  size="sm"
                  checked={rights[key]}
                  disabled={pending}
                  aria-label={`${label} for ${row.name}`}
                  onCheckedChange={(on) =>
                    save(
                      () =>
                        setSalesAccess(row.id, {
                          ...rights,
                          [key]: on,
                        }),
                      {
                        soon: () => show({ ...rights, [key]: on }),
                        notice: "Access changed",
                        loud: true,
                      },
                    )
                  }
                />
                {label}
              </Label>
            ) : null,
          )}
        </div>
      )}
    </li>
  );
}
