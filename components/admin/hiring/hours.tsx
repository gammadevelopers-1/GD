"use client";

import { useEffect, useState } from "react";
import { CalendarPlus, Plus, X } from "lucide-react";

import {
  disconnectCalendar,
  hoursPreview,
  saveHours,
} from "@/app/(admin)/hiring/booking-actions";
import {
  ConfirmButton,
  FormDialog,
  FormField,
  Pills,
  TimePicker,
} from "@/components/admin/sales/controls";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type {
  InterviewHours,
  MyCalendar,
  OtherHours,
  Scheduling,
} from "@/data/hiring";
import { formatDateKey, formatTime } from "@/lib/booking/schedule";
import type { HoursPreview } from "@/lib/hiring/booking";
import {
  clockText,
  INTERVIEW_LENGTHS,
  parseHours,
  WEEKDAYS,
  type WeekHours,
} from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";

export function ConnectCalendar({
  back,
  again,
}: {
  back: string;
  again?: boolean;
}) {
  return (
    <Button asChild size="lg">
      <a href={`/api/calendar/connect?from=${encodeURIComponent(back)}`}>
        <CalendarPlus data-icon="inline-start" />
        {again ? "Connect again" : "Connect Google Calendar"}
      </a>
    </Button>
  );
}

export function HoursDialog({
  open,
  onClose,
  campaignId,
  mine,
  scheduling,
}: {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  mine: InterviewHours | null;
  scheduling: Scheduling;
}) {
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title="Your interview hours"
      note="Candidates pick from these times, whoever is first. They repeat every week."
      land
    >
      {open ? (
        <HoursForm
          campaignId={campaignId}
          mine={mine}
          calendar={scheduling.myCalendar}
          others={scheduling.otherHours}
          onDone={onClose}
        />
      ) : null}
    </FormDialog>
  );
}

const USUAL: [string, string] = ["14:00", "18:00"];

const later = (clock: string, hours: number) =>
  `${String(Math.min(23, Number(clock.slice(0, 2)) + hours)).padStart(2, "0")}:${clock.slice(3)}`;

function HoursForm({
  campaignId,
  mine,
  calendar,
  others,
  onDone,
}: {
  campaignId: string;
  mine: InterviewHours | null;
  calendar: MyCalendar;
  others: OtherHours[];
  onDone: () => void;
}) {
  const [minutes, setMinutes] = useState(String(mine?.minutes ?? 30));
  const [week, setWeek] = useState<WeekHours>(mine?.week ?? {});
  const { pending, problem, save } = useSave();
  const leaving = useSave();
  const input = { minutes: Number(minutes), hours: week };
  const picked = Object.values(week).some((windows) => windows.length);

  const setDay = (day: string, windows: [string, string][]) =>
    setWeek((was) => ({ ...was, [day]: windows }));
  // A new day starts with the times of the last one that was set.
  const start = (): [string, string][] => {
    const last = WEEKDAYS.map(({ value }) => week[value])
      .filter((windows) => windows?.length)
      .at(-1);
    return last ? last.map(([from, to]) => [from, to]) : [USUAL];
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => saveHours(campaignId, input), {
          notice: "Hours saved",
          done: onDone,
        });
      }}
    >
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="min-w-0 space-y-5">
          <FormField label="One interview takes">
            <Pills
              label="One interview takes"
              value={minutes}
              onChange={setMinutes}
              options={INTERVIEW_LENGTHS.map((length) => ({
                value: String(length),
                label: length === 60 ? "1 hour" : `${length} min`,
              }))}
            />
          </FormField>

          <ul className="divide-border divide-y">
            {WEEKDAYS.map(({ value: day, label }) => {
              const windows = week[day] ?? [];
              const taken = others.flatMap((other) =>
                (other.week[day] ?? []).map(
                  ([from, to]) =>
                    `${clockText(from)} to ${clockText(to)} is on ${other.title}`,
                ),
              );
              return (
                <li
                  key={day}
                  className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-3 py-2"
                >
                  <label className="flex h-9 cursor-pointer items-center gap-2 text-[14px] font-medium md:h-8">
                    <Checkbox
                      checked={windows.length > 0}
                      onCheckedChange={(on) =>
                        setDay(day, on === true ? start() : [])
                      }
                    />
                    {label}
                  </label>
                  <div className="min-w-0 space-y-2">
                    {windows.map(([from, to], index) => (
                      <div
                        key={index}
                        className="grid max-w-sm grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_2.25rem] items-center gap-2 max-sm:gap-1.5 max-sm:[&_svg[data-icon]]:hidden"
                      >
                        <TimePicker
                          label={`${label} from`}
                          value={from}
                          onChange={(next) =>
                            setDay(
                              day,
                              windows.map((item, at) =>
                                at === index ? [next, item[1]] : item,
                              ),
                            )
                          }
                        />
                        <span className="text-muted-foreground text-[13px]">
                          to
                        </span>
                        <TimePicker
                          label={`${label} to`}
                          value={to}
                          onChange={(next) =>
                            setDay(
                              day,
                              windows.map((item, at) =>
                                at === index ? [item[0], next] : item,
                              ),
                            )
                          }
                        />
                        {index ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove this time on ${label}`}
                            onClick={() =>
                              setDay(
                                day,
                                windows.filter((_, at) => at !== index),
                              )
                            }
                          >
                            <X />
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Add another time on ${label}`}
                            disabled={windows.length >= 4}
                            onClick={() => {
                              const end = windows.at(-1)![1];
                              setDay(day, [
                                ...windows,
                                [later(end, 1), later(end, 2)],
                              ]);
                            }}
                          >
                            <Plus />
                          </Button>
                        )}
                      </div>
                    ))}
                    {taken.length ? (
                      <p className="text-muted-foreground py-1.5 text-[13px] leading-5">
                        {taken.join(", ")}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <Preview campaignId={campaignId} minutes={minutes} week={week} />
      </div>

      {calendar ? (
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-1 text-[13px] leading-6">
          <span className="min-w-0 break-words">
            Checked against {calendar.email}
            {calendar.source === "sales" ? " (the Sales calendar)" : ""}.
          </span>
          {calendar.source === "own" ? (
            <ConfirmButton
              variant="link"
              size="none"
              className="text-muted-foreground hover:text-foreground h-auto p-0 text-[13px] font-normal underline underline-offset-4"
              pending={leaving.pending}
              question="Disconnect your calendar?"
              note="Interviews already booked stay on it. New candidates cannot book you until you connect again."
              confirm="Disconnect"
              onConfirm={() =>
                leaving.save(() => disconnectCalendar(), {
                  notice: "Calendar disconnected",
                  loud: true,
                  done: onDone,
                })
              }
            >
              Disconnect
            </ConfirmButton>
          ) : null}
        </p>
      ) : null}

      <FormEnd
        pending={pending}
        disabled={!picked && !mine}
        label="Save hours"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}

// The next seven days as candidates would get them, with the times that
// clash with another meeting crossed out.
function Preview({
  campaignId,
  minutes,
  week,
}: {
  campaignId: string;
  minutes: string;
  week: WeekHours;
}) {
  const key = JSON.stringify({ minutes: Number(minutes), hours: week });
  const [answer, setAnswer] = useState<{
    key: string;
    days: HoursPreview["days"];
    timezone: string;
    problem: string;
  } | null>(null);
  const checked = parseHours(JSON.parse(key));
  const empty = checked.ok && !Object.keys(checked.value.hours).length;
  const ready = checked.ok && !empty;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    const timer = window.setTimeout(async () => {
      const result = await hoursPreview(campaignId, JSON.parse(key)).catch(
        () => null,
      );
      if (!live) return;
      setAnswer({
        key,
        days: result?.ok ? result.data.days : [],
        timezone: result?.ok ? result.data.timezone : "Asia/Karachi",
        problem: result?.ok
          ? ""
          : (result?.message ?? "The times could not be checked."),
      });
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [campaignId, key, ready]);

  const clash = answer?.days.some((day) =>
    day.times.some((time) => !time.free),
  );
  const waiting = ready && answer?.key !== key;

  return (
    <div className="bg-muted min-w-0 rounded-2xl p-4">
      <p className="text-[14px] font-medium">Next 7 days</p>
      <p className="text-muted-foreground mt-0.5 text-[13px] leading-5">
        {!checked.ok
          ? checked.message
          : empty
            ? "Tick a day to offer times."
            : answer?.problem
              ? answer.problem
              : !answer
                ? "Checking your calendar"
                : clash
                  ? "You are busy at the crossed out times. Candidates do not see them."
                  : "What candidates see."}
      </p>
      {ready && answer && !answer.problem ? (
        <ul
          className={cn(
            "mt-3 max-h-72 space-y-3 overflow-y-auto transition-opacity",
            waiting && "opacity-50",
          )}
        >
          {answer.days.length ? (
            answer.days.map((day) => (
              <li key={day.date}>
                <p className="text-muted-foreground text-[12px]">
                  {formatDateKey(day.date, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  })}
                </p>
                <ul className="mt-1 flex flex-wrap gap-1">
                  {day.times.map((time) => (
                    <li
                      key={time.at}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[12px] leading-5 tabular-nums",
                        time.free
                          ? "bg-background"
                          : "text-muted-foreground line-through",
                      )}
                    >
                      {formatTime(time.at, answer.timezone)}
                    </li>
                  ))}
                </ul>
              </li>
            ))
          ) : (
            <li className="text-muted-foreground text-[13px]">
              No times in the next 7 days.
            </li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
