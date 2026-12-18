"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";

import { remindMe } from "@/app/(admin)/sales/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { DateField } from "@/components/admin/sales/stage-dialog";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { FOCUS_RING } from "@/lib/admin-ui";
import { addDays, addMonths } from "@/lib/booking/schedule";
import { weekdayDate } from "@/lib/sales/status";
import { cn } from "@/lib/utils";

export function RemindButton({
  personId,
  meetingId,
  today,
}: {
  personId: string;
  meetingId: string | null;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="admin-ghost"
        size="admin-xs"
        onClick={() => setOpen(true)}
        className="text-xs! font-medium!"
      >
        <Bell className="size-3.5" />
        Remind me
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Remind me"
        size="sm"
      >
        <RemindForm
          key={open ? "open" : "closed"}
          personId={personId}
          meetingId={meetingId}
          today={today}
          onDone={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

function RemindForm({
  personId,
  meetingId,
  today,
  onDone,
}: {
  personId: string;
  meetingId: string | null;
  today: string;
  onDone: () => void;
}) {
  const quick = [
    ["Tomorrow", addDays(today, 1)],
    ["1 week", addDays(today, 7)],
    ["1 month", addMonths(today, 1)],
    ["3 months", addMonths(today, 3)],
  ];
  const [date, setDate] = useState(quick[1][1]);
  const [title, setTitle] = useState("");
  const { pending, problem, save } = useSave();

  return (
    <form
      className="space-y-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => remindMe(personId, meetingId, date, title), {
          done: (step) => {
            toast.success(
              `Reminder set for ${weekdayDate(step?.dueOn ?? date)}`,
            );
            onDone();
          },
        });
      }}
    >
      <div role="group" aria-label="When" className="grid grid-cols-4 gap-1.5">
        {quick.map(([label, value]) => (
          <Button
            key={label}
            type="button"
            variant="bare"
            size="none"
            aria-pressed={date === value}
            onClick={() => setDate(value)}
            className={cn(
              "h-8 rounded-lg border text-[12px]! font-medium!",
              FOCUS_RING,
              date === value
                ? "border-gd-green-edge bg-gd-green/15 text-gd-green-ink"
                : "border-black/[0.09] bg-white text-black/65 hover:text-black",
            )}
          >
            {label}
          </Button>
        ))}
      </div>
      <DateField label="Date" value={date} onChange={setDate} />
      <TextField
        id="remind-title"
        label="What for"
        value={title}
        onChange={setTitle}
        placeholder="Get back to them"
        maxLength={300}
        autoFocus
      />
      {problem ? <Problem>{problem.message}</Problem> : null}
      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="admin-ghost"
          size="admin-lg"
          onClick={onDone}
          className="text-[13px]! font-medium!"
        >
          Cancel
        </Button>
        <SubmitButton pending={pending} disabled={!date}>
          Save
        </SubmitButton>
      </div>
    </form>
  );
}
