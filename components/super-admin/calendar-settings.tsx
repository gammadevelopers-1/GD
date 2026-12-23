"use client";

import { useEffect, useState, useTransition } from "react";
import { Copy, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { saveSettings } from "@/app/(super-admin)/super-admin/actions";
import { TimezonePicker } from "@/components/booking/timezone-picker";
import { FormSelect } from "@/components/common/form-select";
import { QuestionsEditor } from "@/components/super-admin/questions-editor";
import { Field, PanelTitle, TabBar } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PANEL } from "@/lib/admin-ui";
import type { BookingQuestion } from "@/lib/booking/questions";
import { isEmail } from "@/lib/booking/questions";
import {
  formatDateKey,
  runsOvernight,
  type HoursWindow,
} from "@/lib/booking/schedule";
import type { BookingBlock, BookingSettings } from "@/lib/booking/types";
import {
  blockToRow,
  parseBlocks,
  parseSettings,
  type BlockRow,
  type SettingsDraft,
} from "@/lib/booking/validate";
import { cn } from "@/lib/utils";

const DAYS = [
  { key: "1", label: "Monday" },
  { key: "2", label: "Tuesday" },
  { key: "3", label: "Wednesday" },
  { key: "4", label: "Thursday" },
  { key: "5", label: "Friday" },
  { key: "6", label: "Saturday" },
  { key: "0", label: "Sunday" },
] as const;

const DEFAULT_WINDOW: HoursWindow = ["09:00", "17:00"];

const toDate = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};

const toKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const minutes = (value: number) =>
  value % 60 === 0 && value
    ? `${value / 60} ${value === 60 ? "hour" : "hours"}`
    : `${value} minutes`;

const hours = (value: number) =>
  value === 0
    ? "No notice needed"
    : value % 24 === 0
      ? `${value / 24} ${value === 24 ? "day" : "days"}`
      : `${value} ${value === 1 ? "hour" : "hours"}`;

const days = (value: number) => `${value} ${value === 1 ? "day" : "days"}`;

const options = (
  values: number[],
  current: number,
  text: (value: number) => string,
) =>
  [...new Set([...values, current])]
    .sort((a, b) => a - b)
    .map((value) => ({ value: String(value), label: text(value) }));

function startDraft(settings: BookingSettings): SettingsDraft {
  const { remindersRanAt, ...draft } = settings;
  void remindersRanAt;
  return {
    ...draft,
    weeklyHours: Object.fromEntries(
      Object.entries(draft.weeklyHours).map(([day, windows]) => [
        day,
        windows.map(([from, to]): HoursWindow => [
          from,
          to === "24:00" ? "00:00" : to,
        ]),
      ]),
    ),
  };
}

export function CalendarSettings({
  settings,
  blocks,
  questions,
  today,
  tab,
}: {
  settings: BookingSettings;
  blocks: BookingBlock[];
  questions: BookingQuestion[];
  today: string;
  tab: string;
}) {
  const [draft, setDraft] = useState(() => startDraft(settings));
  const [rows, setRows] = useState<BlockRow[]>(() =>
    blocks.map((block) => blockToRow(block, settings.timezone)),
  );
  const [saved, setSaved] = useState(() => JSON.stringify([draft, rows]));
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify([draft, rows]) !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof SettingsDraft>(
    key: K,
    value: SettingsDraft[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));

  function save() {
    const checked = parseSettings(draft);
    if (!checked.ok) return void toast.error(checked.error);
    const checkedRows = parseBlocks(rows, checked.value.timezone);
    if (!checkedRows.ok) return void toast.error(checkedRows.error);

    const sending = JSON.stringify([draft, rows]);
    startTransition(async () => {
      try {
        const result = await saveSettings({ settings: draft, blocks: rows });
        if (!result.ok) return void toast.error(result.message);
        toast.success(result.message);
        setSaved(sending);
      } catch {
        toast.error("That did not save. Please try again.");
      }
    });
  }

  return (
    <Tabs defaultValue={tab} className="flex-col gap-5">
      <TabBar
        label="Calendar settings"
        tabs={[
          { value: "availability", label: "Availability" },
          { value: "meeting", label: "Meeting and emails" },
          { value: "questions", label: "Questions" },
        ]}
      />

      <TabsContent value="availability" className="text-[13px]">
        <Availability
          draft={draft}
          set={set}
          rows={rows}
          setRows={setRows}
          today={today}
        />
      </TabsContent>
      <TabsContent value="meeting" className="text-[13px]">
        <MeetingPanel draft={draft} set={set} />
      </TabsContent>
      <TabsContent
        value="questions"
        forceMount
        className="text-[13px] data-[state=inactive]:hidden"
      >
        <QuestionsEditor questions={questions} />
      </TabsContent>

      {dirty ? (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-black/[0.1] bg-white px-4 py-3 shadow-[0_18px_44px_rgba(20,23,26,0.14)]">
          <p className="text-[13px] font-medium">You have unsaved changes</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="admin-secondary"
              size="admin-lg"
              disabled={pending}
              onClick={() => {
                const [oldDraft, oldRows] = JSON.parse(saved);
                setDraft(oldDraft);
                setRows(oldRows);
              }}
            >
              Undo
            </Button>
            <Button
              type="button"
              variant="admin-cta"
              size="admin-lg"
              data-button-fill
              disabled={pending}
              onClick={save}
            >
              {pending ? <Loader2 className="animate-spin" /> : null}
              <span>Save changes</span>
            </Button>
          </div>
        </div>
      ) : null}
    </Tabs>
  );
}

type SetField = <K extends keyof SettingsDraft>(
  key: K,
  value: SettingsDraft[K],
) => void;

function Availability({
  draft,
  set,
  rows,
  setRows,
  today,
}: {
  draft: SettingsDraft;
  set: SetField;
  rows: BlockRow[];
  setRows: React.Dispatch<React.SetStateAction<BlockRow[]>>;
  today: string;
}) {
  const setDay = (day: string, windows: HoursWindow[]) =>
    set("weeklyHours", { ...draft.weeklyHours, [day]: windows });

  const editRow = (key: string, change: Partial<BlockRow>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...change } : row)),
    );

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">
        <section className={cn(PANEL, "p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <label
              htmlFor="accepting"
              className="flex items-center gap-3 text-[14px] font-semibold"
            >
              <Switch
                id="accepting"
                checked={draft.isAccepting}
                onCheckedChange={(checked) => set("isAccepting", checked)}
              />
              {draft.isAccepting
                ? "Taking new bookings"
                : "Not taking new bookings"}
            </label>
            <TimezonePicker
              value={draft.timezone}
              onChange={(zone) => set("timezone", zone)}
              className="h-10 w-full rounded-xl sm:w-60 md:h-8"
            />
          </div>
        </section>

        <section className={cn(PANEL, "p-5")}>
          <PanelTitle title="Weekly hours" />
          <ul className="divide-y divide-black/[0.06]">
            {DAYS.map((day) => {
              const windows = draft.weeklyHours[day.key] ?? [];
              return (
                <li
                  key={day.key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[150px_minmax(0,1fr)_auto]"
                >
                  <label
                    htmlFor={`day-${day.key}`}
                    className="flex h-9 items-center gap-3 text-[13.5px] font-medium md:h-8"
                  >
                    <Switch
                      id={`day-${day.key}`}
                      size="sm"
                      checked={windows.length > 0}
                      onCheckedChange={(checked) =>
                        setDay(day.key, checked ? [DEFAULT_WINDOW] : [])
                      }
                    />
                    {day.label}
                  </label>

                  <div className="space-y-2 max-sm:order-last max-sm:col-span-2">
                    {windows.length ? (
                      windows.map((window, index) => (
                        <div
                          key={index}
                          className="flex flex-wrap items-center gap-2 max-sm:gap-1.5"
                        >
                          <TimeInput
                            label={`${day.label} from`}
                            value={window[0]}
                            onChange={(value) =>
                              setDay(
                                day.key,
                                windows.map((item, at) =>
                                  at === index ? [value, item[1]] : item,
                                ),
                              )
                            }
                          />
                          <span className="text-black/55">to</span>
                          <TimeInput
                            label={`${day.label} to`}
                            value={window[1]}
                            onChange={(value) =>
                              setDay(
                                day.key,
                                windows.map((item, at) =>
                                  at === index ? [item[0], value] : item,
                                ),
                              )
                            }
                          />
                          <Button
                            type="button"
                            variant="admin-icon-danger"
                            size="none"
                            aria-label={`Remove these ${day.label} hours`}
                            onClick={() =>
                              setDay(
                                day.key,
                                windows.filter((_, at) => at !== index),
                              )
                            }
                          >
                            <X className="size-4" />
                          </Button>
                          {runsOvernight(window) && window[1] !== "00:00" ? (
                            <span className="text-[12px] text-black/55">
                              ends next day
                            </span>
                          ) : null}
                        </div>
                      ))
                    ) : (
                      <p className="flex h-9 items-center text-black/55 md:h-8">
                        Not available
                      </p>
                    )}
                  </div>

                  {windows.length ? (
                    <div className="flex h-9 items-center gap-1 md:h-8">
                      <IconAction
                        label={`Add more hours on ${day.label}`}
                        onClick={() =>
                          setDay(day.key, [...windows, ["18:00", "20:00"]])
                        }
                      >
                        <Plus className="size-4" />
                      </IconAction>
                      <IconAction
                        label={`Copy ${day.label} to every open day`}
                        onClick={() => {
                          set(
                            "weeklyHours",
                            Object.fromEntries(
                              DAYS.filter(
                                (item) =>
                                  item.key === day.key ||
                                  draft.weeklyHours[item.key]?.length,
                              ).map((item) => [item.key, windows]),
                            ),
                          );
                          toast.success(
                            `${day.label} hours copied to every open day.`,
                          );
                        }}
                      >
                        <Copy className="size-4" />
                      </IconAction>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={cn(PANEL, "p-5")}>
          <PanelTitle title="Blocked times">
            <Button
              type="button"
              variant="admin-secondary"
              size="admin"
              onClick={() =>
                setRows((current) => [
                  ...current,
                  {
                    key: `new-${Date.now()}`,
                    date: today,
                    from: "13:00",
                    to: "14:00",
                    label: "",
                  },
                ])
              }
            >
              <Plus />
              Block a time
            </Button>
          </PanelTitle>
          {rows.length ? (
            <ul className="space-y-2.5">
              {rows.map((row) => (
                <li
                  key={row.key}
                  className="flex flex-wrap items-center gap-2 rounded-[14px] border border-black/[0.06] bg-white/60 p-2.5"
                >
                  <Input
                    type="date"
                    variant="admin"
                    aria-label="Date"
                    min={today}
                    value={row.date}
                    onChange={(event) =>
                      editRow(row.key, { date: event.target.value })
                    }
                    className="h-9 w-[148px] tabular-nums md:h-8"
                  />
                  <TimeInput
                    label="From"
                    value={row.from}
                    onChange={(from) => editRow(row.key, { from })}
                  />
                  <span className="text-black/55">to</span>
                  <TimeInput
                    label="To"
                    value={row.to}
                    onChange={(to) => editRow(row.key, { to })}
                  />
                  <Input
                    variant="admin"
                    aria-label="Reason, only you see it"
                    placeholder="Reason, only you see it"
                    maxLength={120}
                    value={row.label}
                    onChange={(event) =>
                      editRow(row.key, { label: event.target.value })
                    }
                    className="h-9 min-w-40 flex-1 md:h-8"
                  />
                  <Button
                    type="button"
                    variant="admin-icon-danger"
                    size="none"
                    aria-label="Remove this blocked time"
                    onClick={() =>
                      setRows((current) =>
                        current.filter((item) => item.key !== row.key),
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-black/55">Nothing blocked</p>
          )}
        </section>
      </div>

      <section className={cn(PANEL, "p-5")}>
        <PanelTitle title="Days off" />
        <Calendar
          mode="multiple"
          weekStartsOn={1}
          selected={draft.daysOff.map(toDate)}
          onSelect={(dates: Date[] | undefined) =>
            set("daysOff", (dates ?? []).map(toKey).sort())
          }
          disabled={{ before: toDate(today) }}
          today={toDate(today)}
          className="w-full bg-transparent p-0"
          classNames={{ root: "w-full" }}
        />
        {draft.daysOff.filter((day) => day >= today).length ? (
          <ul className="mt-4 flex flex-wrap gap-1.5 border-t border-black/[0.07] pt-4">
            {draft.daysOff
              .filter((day) => day >= today)
              .map((day) => (
                <li
                  key={day}
                  className="flex items-center gap-1 rounded-full border border-black/10 bg-white py-0.5 pr-1 pl-2.5 text-[12px] font-medium tabular-nums"
                >
                  {formatDateKey(day, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  })}
                  <Button
                    type="button"
                    variant="admin-icon-danger"
                    size="none"
                    aria-label={`Remove ${formatDateKey(day)}`}
                    onClick={() =>
                      set(
                        "daysOff",
                        draft.daysOff.filter((item) => item !== day),
                      )
                    }
                    className="size-6 rounded-full"
                  >
                    <X className="size-3.5" />
                  </Button>
                </li>
              ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="admin-icon"
          size="none"
          aria-label={label}
          onClick={onClick}
          className="size-8 text-black/55"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function TimeInput({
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
      step={300}
      required
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 w-[122px] tabular-nums max-sm:w-[106px] max-sm:px-2 md:h-8"
    />
  );
}

const SELECT =
  "h-10 md:h-8 w-full rounded-xl border-black/[0.09] bg-white px-3";

function MeetingPanel({ draft, set }: { draft: SettingsDraft; set: SetField }) {
  const [email, setEmail] = useState("");

  function addEmail() {
    const next = email.trim().toLowerCase();
    if (!next) return;
    if (!isEmail(next)) return void toast.error("That email looks wrong.");
    if (!draft.notifyEmails.includes(next))
      set("notifyEmails", [...draft.notifyEmails, next]);
    setEmail("");
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
      <section className={cn(PANEL, "p-5")}>
        <PanelTitle title="What guests see" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Host name" htmlFor="host-name">
            <Input
              id="host-name"
              variant="admin"
              maxLength={80}
              value={draft.hostName}
              onChange={(event) => set("hostName", event.target.value)}
              className="h-10 md:h-8"
            />
          </Field>
          <Field label="Host title" htmlFor="host-title">
            <Input
              id="host-title"
              variant="admin"
              maxLength={120}
              value={draft.hostTitle}
              onChange={(event) => set("hostTitle", event.target.value)}
              className="h-10 md:h-8"
            />
          </Field>
          <Field
            label="Meeting name"
            htmlFor="meeting-title"
            className="sm:col-span-2"
          >
            <Input
              id="meeting-title"
              variant="admin"
              maxLength={120}
              value={draft.meetingTitle}
              onChange={(event) => set("meetingTitle", event.target.value)}
              className="h-10 md:h-8"
            />
          </Field>
          <Field
            label="Meeting link (Google Meet or Zoom)"
            htmlFor="meeting-url"
            className="sm:col-span-2"
          >
            <Input
              id="meeting-url"
              type="url"
              variant="admin"
              placeholder="https://meet.google.com/..."
              value={draft.meetingUrl ?? ""}
              onChange={(event) =>
                set("meetingUrl", event.target.value || null)
              }
              className="h-10 md:h-8"
            />
          </Field>
        </div>
      </section>

      <section className={cn(PANEL, "p-5")}>
        <PanelTitle title="Booking rules" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Meeting length" htmlFor="duration">
            <FormSelect
              id="duration"
              value={String(draft.durationMinutes)}
              onValueChange={(value) => set("durationMinutes", Number(value))}
              options={options(
                [15, 20, 30, 45, 60, 90],
                draft.durationMinutes,
                minutes,
              )}
              triggerClassName={SELECT}
            />
          </Field>
          <Field label="Offer a start time every" htmlFor="step">
            <FormSelect
              id="step"
              value={String(draft.stepMinutes)}
              onValueChange={(value) => set("stepMinutes", Number(value))}
              options={options([15, 30, 60], draft.stepMinutes, minutes)}
              triggerClassName={SELECT}
            />
          </Field>
          <Field label="Gap between meetings" htmlFor="buffer">
            <FormSelect
              id="buffer"
              value={String(draft.bufferMinutes)}
              onValueChange={(value) => set("bufferMinutes", Number(value))}
              options={options(
                [0, 5, 10, 15, 30, 60],
                draft.bufferMinutes,
                (value) => (value ? minutes(value) : "No gap"),
              )}
              triggerClassName={SELECT}
            />
          </Field>
          <Field label="Shortest notice" htmlFor="notice">
            <FormSelect
              id="notice"
              value={String(draft.minNoticeHours)}
              onValueChange={(value) => set("minNoticeHours", Number(value))}
              options={options(
                [0, 1, 2, 4, 8, 12, 24, 48],
                draft.minNoticeHours,
                hours,
              )}
              triggerClassName={SELECT}
            />
          </Field>
          <Field label="How far ahead they can book" htmlFor="ahead">
            <FormSelect
              id="ahead"
              value={String(draft.maxDaysAhead)}
              onValueChange={(value) => set("maxDaysAhead", Number(value))}
              options={options(
                [7, 14, 30, 45, 60, 90],
                draft.maxDaysAhead,
                days,
              )}
              triggerClassName={SELECT}
            />
          </Field>
        </div>
      </section>

      <section className={cn(PANEL, "p-5")}>
        <PanelTitle title="Who gets told about bookings" />
        <ul className="flex flex-wrap gap-2">
          {draft.notifyEmails.map((item) => (
            <li
              key={item}
              className="flex max-w-full items-center gap-1 rounded-full border border-black/10 bg-white py-1 pr-1 pl-3 text-[13px] font-medium"
            >
              <span className="truncate">{item}</span>
              <Button
                type="button"
                variant="admin-icon-danger"
                size="none"
                aria-label={`Remove ${item}`}
                onClick={() =>
                  set(
                    "notifyEmails",
                    draft.notifyEmails.filter((other) => other !== item),
                  )
                }
                className="size-6 rounded-full"
              >
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            addEmail();
          }}
          className="mt-3 flex gap-2"
        >
          <Input
            type="email"
            variant="admin"
            aria-label="Add an email"
            placeholder="name@gammadevelopers.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-10 md:h-8"
          />
          <Button type="submit" variant="admin-secondary" size="admin-lg">
            <Plus />
            Add
          </Button>
        </form>
      </section>

      <section className={cn(PANEL, "p-5")}>
        <PanelTitle title="Reminder on the meeting day" />
        <Field
          label="Send it at this time, in the guest's time zone"
          htmlFor="reminder-time"
        >
          <Input
            id="reminder-time"
            type="time"
            variant="admin"
            required
            value={draft.reminderTime}
            onChange={(event) => set("reminderTime", event.target.value)}
            className="h-10 w-[140px] tabular-nums md:h-8"
          />
        </Field>
      </section>
    </div>
  );
}
