import {
  MonthNav,
  type MonthStep,
} from "@/components/admin/attendance/month-nav";
import type { PersonMonth } from "@/data/attendance";
import { PANEL, TONE_INK, TONE_SOFT, type Tone } from "@/lib/admin-ui";
import {
  dayStatus,
  daysOf,
  isoWeekday,
  lateText,
  TEAM_ZONE,
  WEEK_DAYS,
  type DayStatus,
} from "@/lib/attendance/days";
import { formatTime } from "@/lib/booking/schedule";
import { clockLabel } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

export const DAY_TONE: Record<DayStatus, Tone> = {
  present: "ok",
  off: "info",
  absent: "danger",
};

export const DAY_LABEL: Record<DayStatus, string> = {
  present: "Present",
  off: "Off",
  absent: "Absent",
};

export function PersonMonthView({
  month,
  today,
  record,
  step,
}: {
  month: string;
  today: string;
  record: PersonMonth;
  step: MonthStep;
}) {
  const days = daysOf(month);
  const marks = new Map(record.days.map((item) => [item.day, item]));
  const { present, late, off, absent } = record.month;
  const left = record.year.leaves - record.year.off;
  const facts = [
    { label: "Present", value: present, tone: "ok" as Tone },
    { label: "Late", value: late, tone: "warning" as Tone },
    { label: "Off", value: off, tone: "info" as Tone },
    { label: "Absent", value: absent, tone: "danger" as Tone },
  ];

  return (
    <>
      <dl className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {facts.map((fact) => (
          <div key={fact.label} className={cn(PANEL, "rounded-2xl p-4")}>
            <dt className="text-muted-foreground text-[13px]">{fact.label}</dt>
            <dd
              className={cn(
                "mt-1 text-2xl leading-8 font-semibold tabular-nums",
                fact.value > 0 && TONE_INK[fact.tone],
              )}
            >
              {fact.value}
            </dd>
          </div>
        ))}
        <div className={cn(PANEL, "rounded-2xl p-4 max-md:col-span-2")}>
          <dt className="text-muted-foreground text-[13px]">
            Leaves left in {month.slice(0, 4)}
          </dt>
          <dd
            className={cn(
              "mt-1 text-2xl leading-8 font-semibold tabular-nums",
              left < 0 && TONE_INK.danger,
            )}
          >
            {left}
            <span className="text-muted-foreground ml-1.5 text-[13px] font-normal tracking-normal">
              of {record.year.leaves}
            </span>
          </dd>
        </div>
      </dl>

      <section className={cn(PANEL, "p-3 sm:p-5")}>
        <div className="mb-3 flex flex-col items-center gap-1">
          <MonthNav month={month} today={today} step={step} />
          {record.month.availableFrom ? (
            <p className="text-muted-foreground text-[13px] tabular-nums">
              Available from {clockLabel(record.month.availableFrom)}
            </p>
          ) : null}
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {WEEK_DAYS.map((name) => (
            <span
              key={name}
              className="text-muted-foreground pb-1 text-center text-xs"
            >
              {name}
            </span>
          ))}
          {days.map((day, index) => {
            const mark = marks.get(day);
            const workDay = record.workDays.includes(isoWeekday(day));
            const status = dayStatus(day, mark, {
              since: record.month.since,
              workDays: record.workDays,
              today,
            });
            const isToday = day === today;
            const inside = (
              <>
                <span className="text-[13px] font-medium tabular-nums">
                  {Number(day.slice(8))}
                </span>
                {status ? (
                  <span className="block w-full text-[10px] leading-3 font-medium sm:truncate sm:text-xs sm:leading-4">
                    {status === "present" && mark?.cameAt
                      ? formatTime(mark.cameAt, TEAM_ZONE)
                      : DAY_LABEL[status]}
                  </span>
                ) : isToday ? (
                  <span className="text-gd-green-ink block w-full text-[10px] leading-3 font-medium sm:truncate sm:text-xs sm:leading-4">
                    Today
                  </span>
                ) : null}
                {mark?.lateBy ? (
                  <span className="block w-full text-[10px] leading-3 sm:truncate sm:text-[11px] sm:leading-4">
                    <span className="sm:hidden">Late</span>
                    <span className="max-sm:hidden">
                      {lateText(mark.lateBy)} late
                    </span>
                  </span>
                ) : null}
                {mark?.note ? (
                  <span className="hidden w-full truncate text-[11px] font-normal opacity-80 sm:block">
                    {mark.note}
                  </span>
                ) : null}
              </>
            );
            const look = cn(
              "flex h-14 min-w-0 flex-col items-start justify-start rounded-lg border px-1.5 py-1 text-left sm:h-20 sm:rounded-xl sm:px-2.5 sm:py-2",
              status
                ? TONE_SOFT[mark?.lateBy ? "warning" : DAY_TONE[status]]
                : workDay && day <= today
                  ? "border-black/[0.07] bg-white"
                  : "text-muted-foreground border-transparent bg-black/[0.025]",
              isToday && "border-gd-green ring-gd-green/30 ring-2",
            );
            return (
              <div
                key={day}
                title={mark?.note ?? undefined}
                style={index ? undefined : { gridColumnStart: isoWeekday(day) }}
              >
                <div className={look}>{inside}</div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
