"use client";

import { useState } from "react";

import { saveSettings, setSalesAccess } from "@/app/(admin)/sales/actions";
import { FormSelect } from "@/components/common/form-select";
import {
  Crumbs,
  Panel,
  Problem,
  SalesHeading,
  SubmitButton,
} from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Field, Pill, TabBar } from "@/components/super-admin/parts";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import type { SettingsTab } from "@/lib/sales/connect";
import type { AccessRow, SalesOptions, SalesSettings } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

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
    <div className="mx-auto max-w-[1080px]">
      <Crumbs
        items={[{ label: "Sales", href: "/sales" }, { label: "Settings" }]}
      />
      <SalesHeading title="Sales settings" />
      <Tabs
        defaultValue={tab}
        onValueChange={(next) =>
          window.history.replaceState(null, "", `/sales/settings?tab=${next}`)
        }
        className="flex-col gap-5"
      >
        <TabBar
          label="Sales settings"
          tabs={[
            { value: "reminders", label: "Reminders" },
            ...(access ? [{ value: "access", label: "Who has access" }] : []),
          ]}
        />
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

const SELECT = "h-10! w-full rounded-xl bg-white";

function Clock({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      type="time"
      variant="admin"
      aria-label={label}
      step={900}
      required
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-32 tabular-nums"
    />
  );
}

function Reminders({ options, now }: { options: SalesOptions; now: number }) {
  const { value, set, submit, pending, problem } = useSettings(options);
  const { jobsRanAt, timezone } = options.settings;
  const fresh =
    jobsRanAt !== null && now - new Date(jobsRanAt).getTime() < 30 * 60_000;
  return (
    <Panel
      title="Reminders"
      action={
        fresh ? (
          <Pill tone="ok">Running</Pill>
        ) : (
          <Pill tone="warning">Not running</Pill>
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
          <p className="rounded-xl border border-amber-700/25 bg-amber-500/10 px-3 py-2 text-[12.5px] leading-5 text-amber-900">
            {jobsRanAt
              ? `Last ran ${formatShortDay(jobsRanAt, timezone)}, ${formatTime(jobsRanAt, timezone)}.`
              : "Reminders have never run."}{" "}
            Run supabase/sales-reminder-cron.sql on the database to start them.
          </p>
        )}
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Remind about a meeting">
            <FormSelect
              ariaLabel="Remind about a meeting"
              value={String(value.remindMinutes)}
              onValueChange={(next) => set({ remindMinutes: Number(next) })}
              triggerClassName={SELECT}
              options={counted(
                [15, 30, 60, 120, 180, 1440],
                value.remindMinutes,
                (item) => `${item === 1440 ? "1 day" : minutes(item)} before`,
              )}
            />
          </Field>
          <Field label="Daily email with what is due">
            <Clock
              label="Daily email time"
              value={value.digestTime}
              onChange={(digestTime) => set({ digestTime })}
            />
          </Field>
          <Field label="Days between LinkedIn messages">
            <FormSelect
              ariaLabel="Days between LinkedIn messages"
              value={String(value.messageGapDays)}
              onValueChange={(next) => set({ messageGapDays: Number(next) })}
              triggerClassName={SELECT}
              options={counted(
                [1, 2, 3, 4, 5, 7, 10, 14],
                value.messageGapDays,
                (item) => `${item} ${item === 1 ? "day" : "days"}`,
              )}
            />
          </Field>
          <Field label="Messages per lead">
            <FormSelect
              ariaLabel="Messages per lead"
              value={String(value.maxMessages)}
              onValueChange={(next) => set({ maxMessages: Number(next) })}
              triggerClassName={SELECT}
              options={counted(
                [1, 2, 3, 4, 5, 6, 8],
                value.maxMessages,
                String,
              )}
            />
          </Field>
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
    <Panel title="Who has access">
      <ul className="-my-1 divide-y divide-black/[0.06]">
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
  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3",
        pending && "opacity-60",
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold">{row.name}</p>
        {row.jobTitle ? (
          <p className="truncate text-[12px] text-black/55">{row.jobTitle}</p>
        ) : null}
      </div>
      {row.owner ? (
        <span className="text-[12.5px] text-black/55">Owner, sees all</span>
      ) : (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {RIGHTS.map(([key, label]) =>
            key === "use" || row.use ? (
              <label
                key={key}
                className="flex items-center gap-2 text-[12.5px] text-black/70"
              >
                <Switch
                  size="sm"
                  checked={row[key]}
                  disabled={pending}
                  aria-label={`${label} for ${row.name}`}
                  onCheckedChange={(on) =>
                    save(
                      () =>
                        setSalesAccess(row.id, {
                          use: row.use,
                          setup: row.setup,
                          review: row.review,
                          [key]: on,
                        }),
                      { notice: "Access changed", loud: true },
                    )
                  }
                />
                {label}
              </label>
            ) : null,
          )}
        </div>
      )}
    </li>
  );
}
