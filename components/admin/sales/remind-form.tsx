"use client";

import { useState } from "react";
import { Clock, X } from "lucide-react";

import { remind, type AskForm } from "@/app/(admin)/sales/actions";
import type { AskLead } from "@/components/admin/sales/ask";
import {
  Choose,
  DatePicker,
  FormField,
  Pills,
  TimePicker,
} from "@/components/admin/sales/controls";
import { TextField } from "@/components/admin/sales/person-fields";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { addDays } from "@/lib/booking/schedule";
import { shortDay } from "@/lib/sales/status";

const QUICK = [
  { days: 1, label: "Tomorrow" },
  { days: 3, label: "In 3 days" },
  { days: 7, label: "Next week" },
];

export function RemindForm({
  lead,
  form,
  onDone,
}: {
  lead: AskLead;
  form: AskForm;
  onDone: () => void;
}) {
  const { today, team, me } = form;
  const [date, setDate] = useState(addDays(today, 1));
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [who, setWho] = useState(me);
  const { pending, problem, save } = useSave();

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => remind(lead.id, { who, date, time, note }), {
          notice: `Reminder on ${shortDay(date)}`,
          done: onDone,
        });
      }}
    >
      <Pills
        label="When"
        value={date}
        onChange={setDate}
        options={QUICK.map(({ days, label }) => ({
          value: addDays(today, days),
          label,
        }))}
      />
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Date">
          <DatePicker
            label="Date"
            value={date}
            from={today}
            onChange={setDate}
          />
        </FormField>
        <FormField label="Time">
          {time ? (
            <div className="flex gap-1.5">
              <div className="min-w-0 flex-1">
                <TimePicker label="Time" value={time} onChange={setTime} />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label="No time"
                onClick={() => setTime("")}
              >
                <X />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="border-input text-muted-foreground w-full justify-start font-normal"
              onClick={() => setTime("10:00")}
            >
              <Clock data-icon="inline-start" />
              Any time
            </Button>
          )}
        </FormField>
      </div>
      <TextField
        id="remind-note"
        label="What did they say?"
        value={note}
        onChange={setNote}
        placeholder="Message me after New Year"
        maxLength={300}
        autoFocus
      />
      {team.length > 1 ? (
        <FormField label="Who">
          <Choose
            label="Who"
            value={who}
            onChange={setWho}
            options={[
              ...(team.some((member) => member.id === me)
                ? []
                : [{ value: me, label: "Me" }]),
              ...team.map((member) => ({
                value: member.id,
                label: member.id === me ? "Me" : member.name,
              })),
            ]}
          />
        </FormField>
      ) : null}
      <FormEnd
        pending={pending}
        label="Remind me"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
