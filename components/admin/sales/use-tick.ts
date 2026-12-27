"use client";

import { useOptimistic } from "react";
import { toast } from "sonner";

import { tickStep } from "@/app/(admin)/sales/actions";
import { ask } from "@/components/admin/sales/ask";
import { useSave } from "@/components/admin/sales/use-save";
import { weekdayDate } from "@/lib/sales/status";
import type { Step, Ticked } from "@/lib/sales/types";

function doneText(answer: Ticked | null) {
  if (answer?.next?.dueOn) {
    const what =
      answer.next.kind === "check_in" ? "check in" : "next follow up";
    return `Done, ${what} ${weekdayDate(answer.next.dueOn)}`;
  }
  return answer?.last ? "Done, that was the last follow up" : "Done";
}

// Marks a step done, and asks what is next when nothing else is planned.
export function useTick(
  step: Pick<Step, "id" | "personId" | "name"> & { doneAt?: string | null },
) {
  const { pending, save } = useSave();
  const [done, show] = useOptimistic(Boolean(step.doneAt));

  const reopen = () =>
    save(() => tickStep(step.id, false), {
      soon: () => show(false),
      notice: "Opened again",
      loud: true,
    });
  const finish = (then?: () => void) =>
    save(() => tickStep(step.id, true), {
      soon: () => show(true),
      loud: true,
      done: (answer) => {
        toast.success(doneText(answer), {
          action: { label: "Undo", onClick: reopen },
        });
        then?.();
        if (answer?.ask)
          ask({
            kind: "next",
            lead: { id: step.personId, name: step.name },
          });
      },
    });
  return { pending, done, finish, reopen };
}
