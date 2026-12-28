"use client";

import { useEffect, useState } from "react";
import { CalendarCheck } from "lucide-react";

import { loadPersonMonth } from "@/app/(admin)/attendance/actions";
import { PersonMonthView } from "@/components/admin/attendance/person-month";
import { Modal } from "@/components/admin/projects/modal";
import { Shimmer } from "@/components/admin/skeletons";
import { Button } from "@/components/ui/button";
import type { PersonMonth } from "@/data/attendance";
import { cn } from "@/lib/utils";

type Person = { id: string; fullName: string };

// null: their attendance is not kept.
type Months = Record<string, PersonMonth | null | "failed">;

// Mounted while it is open, so it starts on this month each time.
export function AttendanceDialog({
  person,
  today,
  onClose,
}: {
  person: Person;
  today: string;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [months, setMonths] = useState<Months>({});
  // The month before stays on the screen until the new one is here.
  const [last, setLast] = useState<{ month: string; record: PersonMonth }>();
  const found = months[month];
  const known = month in months;

  useEffect(() => {
    if (known) return;
    let open = true;
    loadPersonMonth(person.id, month)
      .catch(() => "failed" as const)
      .then((record) => {
        if (!open) return;
        setMonths((before) => ({ ...before, [month]: record }));
        if (record && record !== "failed") setLast({ month, record });
      });
    return () => {
      open = false;
    };
  }, [known, month, person.id]);

  const shown =
    found && found !== "failed"
      ? { month, record: found }
      : known
        ? null
        : last;

  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={`Attendance of ${person.fullName}`}
    >
      {shown ? (
        <div
          aria-busy={!known}
          className={cn(
            "transition-opacity duration-150",
            !known && "opacity-50",
          )}
        >
          <PersonMonthView
            month={shown.month}
            today={today}
            record={shown.record}
            step={{ onMonth: setMonth }}
          />
        </div>
      ) : known ? (
        <p className="text-muted-foreground py-10 text-center text-sm">
          {found === "failed"
            ? "The attendance could not be loaded. Close this and try again."
            : "This person does not have to mark attendance."}
        </p>
      ) : (
        <div role="status" aria-label="Loading attendance">
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
            {Array.from({ length: 5 }, (_, index) => (
              <Shimmer
                key={index}
                className="h-[84px] rounded-2xl max-md:last:col-span-2"
              />
            ))}
          </div>
          <Shimmer className="h-96 rounded-[20px]" />
        </div>
      )}
    </Modal>
  );
}

export function AttendanceButton({
  person,
  today,
}: {
  person: Person;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-10 md:h-8"
      >
        <CalendarCheck />
        Attendance
      </Button>
      {open ? (
        <AttendanceDialog
          person={person}
          today={today}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
