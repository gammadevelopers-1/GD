"use client";

import { useState } from "react";
import { Clock } from "lucide-react";

import {
  cancelCall,
  markNoShow,
  rescheduleCall,
  saveResult,
  type AskForm,
} from "@/app/(admin)/sales/actions";
import {
  DatePicker,
  FormField,
  Pills,
  TimePicker,
} from "@/components/admin/sales/controls";
import { NextFields, newNext } from "@/components/admin/sales/next-fields";
import { HEAT, Problem, SubmitButton } from "@/components/admin/sales/parts";
import { TextField } from "@/components/admin/sales/person-fields";
import { RichField } from "@/components/admin/sales/rich-field";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, clockOf } from "@/lib/booking/schedule";
import { readDoc } from "@/lib/sales/brief";
import { showAnswer } from "@/lib/sales/google-answer";
import {
  ASKED,
  askedText,
  DEALS,
  isAsked,
  type Deal,
  type NextInput,
  type ResultInput,
} from "@/lib/sales/result";
import {
  TEMPERATURE_LABEL,
  TEMPERATURES,
  type Temperature,
} from "@/lib/sales/stages";
import type { Call } from "@/lib/sales/types";
import { minutesOf, slotAt } from "@/lib/sales/week";
import { cn } from "@/lib/utils";

const WAYS = {
  done: "It happened",
  no_show: "No show",
  moved: "Rescheduled",
  cancelled: "Cancelled",
} as const;
type Way = keyof typeof WAYS;

const SAVE: Record<Way, string> = {
  done: "Save result",
  no_show: "Mark as no show",
  moved: "Save the new time",
  cancelled: "Cancel meeting",
};

type Draft = { way: Way; result: ResultInput; next: NextInput };

// What was typed stays here when the pop up closes, until it is saved.
const drafts = new Map<string, Draft>();

const startOf = (call: Call, form: AskForm): Draft => ({
  way: "done",
  result: {
    kind: call.kind ?? "",
    discussed: readDoc(call.discussed),
    needs: call.needs ?? "",
    asked: call.asked ?? [],
    askedOther: call.askedOther ?? "",
    sendTo: call.sendTo ?? call.email ?? "",
    videoUrl: call.videoUrl ?? "",
    temperature: call.outcome ?? "",
    next: null,
  },
  next: newNext(call.hostId ?? form.me, form.team, form.today),
});

export function ResultForm({
  call,
  form,
  onDone,
  onLater,
}: {
  call: Call;
  form: AskForm;
  onDone: () => void;
  onLater: () => void;
}) {
  const [first] = useState(() => drafts.get(call.id) ?? startOf(call, form));
  const [draft, setDraft] = useState(first);
  // The next step is already there when a saved result is changed.
  const [planning, setPlanning] = useState(!call.resultAt);
  const { pending, problem, setProblem, save } = useSave();
  const { result, next } = draft;
  const waiting = call.status === "booked";
  const way = waiting ? draft.way : "done";

  const change = (make: (before: Draft) => Draft) => {
    setProblem(null);
    setDraft((before) => {
      const after = make(before);
      drafts.set(call.id, after);
      return after;
    });
  };
  const keep = (part: Partial<Draft>) =>
    change((before) => ({ ...before, ...part }));
  const set = (part: Partial<ResultInput>) =>
    change((before) => ({ ...before, result: { ...before.result, ...part } }));

  const [date, setDate] = useState(addDays(form.today, 1));
  const [clock, setClock] = useState(clockOf(call.startsAt, form.timezone));
  const [reason, setReason] = useState("");

  const finish = (notice?: string) => ({
    notice,
    done: () => {
      drafts.delete(call.id);
      onDone();
    },
  });

  const submit = () => {
    if (way === "no_show")
      save(() => markNoShow(call.id), finish("Marked as no show"));
    else if (way === "moved")
      save(
        () =>
          rescheduleCall(
            call.id,
            slotAt(date, minutesOf(clock), form.timezone),
            "",
          ),
        {
          done: (answer) => {
            showAnswer("Meeting moved", answer);
            finish().done();
          },
        },
      );
    else if (way === "cancelled")
      save(
        () => cancelCall(call.id, reason, next),
        finish("Meeting cancelled"),
      );
    else
      save(
        () =>
          saveResult(call.id, {
            ...result,
            discussed: JSON.parse(JSON.stringify(result.discussed)),
            next: planning ? next : null,
          }),
        finish("Result saved"),
      );
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {waiting ? (
        <Tabs
          value={way}
          onValueChange={(value) => keep({ way: value as Way })}
        >
          <TabsList className="max-sm:grid max-sm:h-auto! max-sm:w-full max-sm:grid-cols-2">
            {Object.entries(WAYS).map(([value, label]) => (
              <TabsTrigger
                key={value}
                value={value}
                className="px-4 max-sm:h-8"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}

      {way === "done" ? (
        <div className="grid items-start gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            <RichField
              label="What was discussed"
              doc={readDoc(first.result.discussed)}
              placeholder="A few lines are enough"
              onChange={(discussed) => set({ discussed })}
              className="h-52 lg:h-88"
            />
            <TextField
              id="result-needs"
              label="What they need"
              value={result.needs}
              onChange={(needs) => set({ needs })}
              placeholder="A booking site with online payment"
              maxLength={2000}
            />
            <TextField
              id="result-video"
              label="Kutshot video link"
              value={result.videoUrl}
              onChange={(videoUrl) => set({ videoUrl })}
              placeholder="Optional"
              inputMode="url"
              maxLength={1000}
            />
          </div>
          <div className="bg-muted [&_[data-slot=select-trigger]]:bg-card [&_[data-slot=toggle-group-item][data-state=off]]:bg-card [&_input]:bg-card min-w-0 space-y-4 rounded-2xl p-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <FormField label="Type">
                <Pills
                  label="Type"
                  value={result.kind}
                  onChange={(kind) => set({ kind: kind as Deal })}
                  options={Object.entries(DEALS).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                />
              </FormField>
              <FormField label="How warm are they">
                <Pills
                  label="How warm are they"
                  value={result.temperature}
                  onChange={(value) =>
                    set({ temperature: value as Temperature })
                  }
                  options={TEMPERATURES.map((value) => ({
                    value,
                    label: (
                      <>
                        <span
                          aria-hidden
                          className={cn("size-2 rounded-full", HEAT[value])}
                        />
                        {TEMPERATURE_LABEL[value]}
                      </>
                    ),
                  }))}
                />
              </FormField>
            </div>
            <FormField label="They asked us to send">
              <Pills
                many
                label="They asked us to send"
                value={result.asked}
                onChange={(asked) => set({ asked: asked.filter(isAsked) })}
                options={Object.entries(ASKED).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
            </FormField>
            {result.asked.includes("other") ? (
              <TextField
                id="result-other"
                label="What else"
                value={result.askedOther}
                onChange={(askedOther) => set({ askedOther })}
                maxLength={120}
              />
            ) : null}
            {result.asked.length ? (
              <TextField
                id="result-email"
                label="Send it to"
                value={result.sendTo}
                onChange={(sendTo) => set({ sendTo })}
                type="email"
                placeholder="name@company.com"
                maxLength={254}
              />
            ) : null}
            {planning ? (
              <NextFields
                value={next}
                onChange={(value) => keep({ next: value })}
                team={form.team}
                today={form.today}
                placeholder={
                  result.asked.length
                    ? `Send the ${askedText(result.asked, result.askedOther)}`
                    : undefined
                }
              />
            ) : (
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full"
                onClick={() => setPlanning(true)}
              >
                Add a next step
              </Button>
            )}
          </div>
        </div>
      ) : way === "moved" ? (
        <div className="grid max-w-md grid-cols-2 gap-3">
          <FormField label="New date">
            <DatePicker
              label="New date"
              value={date}
              from={form.today}
              onChange={setDate}
            />
          </FormField>
          <FormField label="Time">
            <TimePicker label="Time" value={clock} onChange={setClock} />
          </FormField>
        </div>
      ) : way === "cancelled" ? (
        <div className="max-w-md space-y-4">
          <TextField
            id="cancel-reason"
            label="Why"
            value={reason}
            onChange={setReason}
            placeholder="Optional"
            maxLength={500}
          />
          <NextFields
            value={next}
            onChange={(value) => keep({ next: value })}
            team={form.team}
            today={form.today}
            placeholder="Ask again in two weeks"
          />
        </div>
      ) : (
        <p className="text-sm">
          {call.bookedBy
            ? `${call.bookedBy} gets a follow up to find a new time.`
            : "A follow up is added to find a new time."}
        </p>
      )}

      {problem ? <Problem>{problem.message}</Problem> : null}
      <DialogFooter className="gap-2">
        {waiting ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="sm:mr-auto"
            disabled={pending}
            onClick={onLater}
          >
            <Clock data-icon="inline-start" />
            Remind me later
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="lg" onClick={onLater}>
            Cancel
          </Button>
        )}
        <SubmitButton pending={pending}>{SAVE[way]}</SubmitButton>
      </DialogFooter>
    </form>
  );
}
