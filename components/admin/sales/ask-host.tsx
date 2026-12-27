"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  askForm,
  resultLater,
  setNext,
  type AskForm,
} from "@/app/(admin)/sales/actions";
import { CanChangeHere } from "@/components/admin/can-change";
import {
  ask,
  useAsk,
  type Ask,
  type AskLead,
} from "@/components/admin/sales/ask";
import { FormDialog } from "@/components/admin/sales/controls";
import { useNow } from "@/components/admin/sales/meeting-light";
import { newNext, NextFields } from "@/components/admin/sales/next-fields";
import { Problem } from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { RemindForm } from "@/components/admin/sales/remind-form";
import { SendForm } from "@/components/admin/sales/send-form";
import { PanelSkeleton } from "@/components/admin/sales/skeletons";
import { useSave } from "@/components/admin/sales/use-save";
import { formatRange, formatShortDay } from "@/lib/booking/schedule";
import type { Call, Soon } from "@/lib/sales/types";

const loadResult = () => import("@/components/admin/sales/result-dialog");

const ResultForm = dynamic(() => loadResult().then((file) => file.ResultForm), {
  ssr: false,
  loading: () => <PanelSkeleton rows={5} />,
});

type Found = { for: Ask; form: AskForm | null; problem: string | null };

function useForm(asked: Ask | null) {
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    if (!asked || asked.kind === "send") return;
    let live = true;
    askForm(asked.kind === "result" ? asked.id : null)
      .then((answer) =>
        answer.ok
          ? { for: asked, form: answer.data, problem: null }
          : { for: asked, form: null, problem: answer.message },
      )
      .catch(() => ({
        for: asked,
        form: null,
        problem: "The server did not answer. Try again.",
      }))
      .then((next) => {
        if (live) setFound(next);
      });
    return () => {
      live = false;
    };
  }, [asked]);
  return found?.for === asked ? found : null;
}

function noteOf(call: Call, timezone: string) {
  return [
    call.company,
    `${formatShortDay(call.startsAt, timezone)}, ${formatRange(call, timezone)}`,
    call.bookedBy ? `booked by ${call.bookedBy}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export function AskHost() {
  const asked = useAsk();
  const found = useForm(asked);
  const form = found?.form ?? null;
  const call = form?.call ?? null;
  const close = () => ask(null);
  // Closing it counts as Remind me later.
  const later = () => {
    close();
    if (call?.status === "booked") resultLater(call.id).catch(() => {});
  };

  const title = !asked
    ? ""
    : asked.kind === "result"
      ? call
        ? `How did the meeting with ${call.name || "this lead"} go?`
        : "How did it go?"
      : asked.kind === "next"
        ? `What is next with ${asked.lead.name || "this lead"}?`
        : asked.kind === "remind"
          ? `Remind me about ${asked.lead.name || "this lead"}`
          : `${asked.step.title} to ${asked.step.name || "this lead"}`;

  return (
    <CanChangeHere on>
      <FormDialog
        open={Boolean(asked)}
        onClose={asked?.kind === "result" ? later : close}
        title={title}
        note={call && form ? noteOf(call, form.timezone) : undefined}
        land={asked?.kind === "result"}
      >
        {!asked ? null : asked.kind === "send" ? (
          <SendForm key={asked.step.id} step={asked.step} onDone={close} />
        ) : found?.problem ? (
          <Problem>{found.problem}</Problem>
        ) : !form ? (
          <PanelSkeleton rows={asked.kind === "result" ? 5 : 3} />
        ) : asked.kind === "result" && call ? (
          <ResultForm
            key={call.id}
            call={call}
            form={form}
            onDone={close}
            onLater={later}
          />
        ) : asked.kind === "next" ? (
          <NextForm lead={asked.lead} form={form} onDone={close} />
        ) : asked.kind === "remind" ? (
          <RemindForm lead={asked.lead} form={form} onDone={close} />
        ) : null}
      </FormDialog>
    </CanChangeHere>
  );
}

function NextForm({
  lead,
  form,
  onDone,
}: {
  lead: AskLead;
  form: AskForm;
  onDone: () => void;
}) {
  const [next, setNextValue] = useState(() =>
    newNext(form.me, form.team, form.today),
  );
  const { pending, problem, save } = useSave();
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => setNext(lead.id, next), {
          notice: "Next step saved",
          done: onDone,
        });
      }}
    >
      <NextFields
        value={next}
        onChange={setNextValue}
        team={form.team}
        today={form.today}
        autoFocus
      />
      <FormEnd
        pending={pending}
        label="Save"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}

// The cookie banner is a dialog too, but it must not hold this back.
const OPEN =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [aria-modal="true"]';

// Asks how a meeting went as soon as it ends, or on the next visit.
export function ResultWatch({ soon, start }: { soon: Soon; start: number }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const now = useNow(start);
  // When this visit asked last. After that only what comes later is asked.
  const askedAt = useRef(0);
  const linked = params.get("result");

  useEffect(() => {
    if (!linked) return;
    ask({ kind: "result", id: linked });
    askedAt.current = Date.now();
    const rest = new URLSearchParams(params);
    rest.delete("result");
    router.replace(rest.size ? `${path}?${rest}` : path, { scroll: false });
  }, [linked, params, path, router]);

  // Only the last one. Older ones wait on the Alerts and Meetings pages.
  const last = soon.meetings
    .filter((item) => item.canFill && new Date(item.endsAt).getTime() <= now)
    .at(-1);
  const since = last ? new Date(last.later ?? last.endsAt).getTime() : 0;
  const due = last && since <= now ? last.id : null;
  // Never on top of another pop up. It is tried again on the next tick.
  useEffect(() => {
    if (!due || linked || since <= askedAt.current) return;
    if (document.querySelector(OPEN)) return;
    askedAt.current = now;
    ask({ kind: "result", id: due });
  }, [due, since, linked, now]);

  return null;
}
