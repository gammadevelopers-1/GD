"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Palmtree } from "lucide-react";
import { markToday } from "@/app/(admin)/attendance/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { TONE_SOFT } from "@/lib/admin-ui";
import { lateText, TEAM_ZONE, type MarkedDay } from "@/lib/attendance/days";
import { formatTime } from "@/lib/booking/schedule";
import { cn } from "@/lib/utils";

// The one button a person presses each day.
export function MarkToday({
  today,
  marked,
  workDay,
}: {
  today: string;
  marked: MarkedDay | undefined;
  workDay: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (status: "present" | "off") =>
    start(async () => {
      const result = await markToday(
        today,
        status,
        status === "off" ? note : "",
      ).catch(() => null);
      if (result?.status === "success") {
        toast.success(result.message);
        setAsking(false);
        return;
      }
      const wrong = result?.message ?? "That could not be saved. Try again.";
      setProblem(wrong);
      if (status === "present") toast.error(wrong);
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {marked ? (
        <span
          className={cn(
            "inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium tabular-nums md:h-8",
            TONE_SOFT[
              marked.status === "off"
                ? "info"
                : marked.lateBy
                  ? "warning"
                  : "ok"
            ],
          )}
        >
          {marked.status === "off" ? (
            <Palmtree className="size-4" />
          ) : (
            <CircleCheck className="size-4" />
          )}
          {marked.status === "off" || !marked.cameAt
            ? "You are off today"
            : `Present since ${formatTime(marked.cameAt, TEAM_ZONE)}${
                marked.lateBy ? `, ${lateText(marked.lateBy)} late` : ""
              }`}
        </span>
      ) : null}
      {workDay && marked?.status !== "off" ? (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => {
            setNote("");
            setProblem(null);
            setAsking(true);
          }}
          className="h-10 md:h-8"
        >
          <Palmtree />I am off
        </Button>
      ) : null}
      {marked?.status === "present" ? null : (
        <Button
          type="button"
          variant="admin-cta"
          size="none"
          data-button-fill
          disabled={pending}
          onClick={() => save("present")}
          className="h-10 max-sm:flex-1 md:h-8"
        >
          {pending && !asking ? (
            <Spinner />
          ) : (
            <CircleCheck className="size-4" />
          )}
          <span className="button-fill-fx__label">Mark me present</span>
        </Button>
      )}

      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title="I am off today"
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save("off");
          }}
        >
          <Input
            variant="admin"
            autoFocus
            aria-label="Reason"
            placeholder="Reason (optional)"
            maxLength={200}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="h-10 md:h-8"
          />
          {problem ? (
            <p role="alert" className="text-destructive text-[13px]">
              {problem}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAsking(false)}
              className="h-10 md:h-8"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending} className="h-10 md:h-8">
              {pending ? <Spinner /> : null}
              Save day off
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
