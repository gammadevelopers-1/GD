"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Palmtree } from "lucide-react";
import { markToday } from "@/app/(admin)/attendance/actions";
import { Modal } from "@/components/admin/projects/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import type { MarkedDay } from "@/lib/attendance/days";
import { formatDateKey } from "@/lib/booking/schedule";

export function MarkToday({
  today,
  marked,
  workDay,
  className,
  children,
}: {
  today: string;
  marked: MarkedDay | undefined;
  workDay: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (status: "present" | "off") =>
    start(async () => {
      const result = await markToday(today, status, note);
      if (result.status === "error") return setProblem(result.message);
      toast.success(result.message);
      setOpen(false);
    });

  return (
    <>
      <Button
        type="button"
        variant="bare"
        size="none"
        aria-label="Mark today"
        className={className}
        onClick={() => {
          setOff(marked?.status === "off");
          setNote(marked?.note ?? "");
          setProblem(null);
          setOpen(true);
        }}
      >
        {children}
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={formatDateKey(today)}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save("off");
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              disabled={pending || marked?.status === "present"}
              onClick={() => save("present")}
              className="h-12"
            >
              {pending && !off ? <Spinner /> : <CircleCheck />}
              {marked?.status === "present" ? "Present" : "I am present"}
            </Button>
            {workDay ? (
              <Button
                type="button"
                variant="outline"
                aria-pressed={off}
                disabled={pending}
                onClick={() => setOff(true)}
                className="h-12"
              >
                <Palmtree />I am off
              </Button>
            ) : null}
          </div>

          {off ? (
            <div className="flex gap-2">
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
              <Button type="submit" disabled={pending} className="h-10 md:h-8">
                {pending ? <Spinner /> : null}
                Save day off
              </Button>
            </div>
          ) : null}

          {problem ? (
            <p role="alert" className="text-destructive text-[13px]">
              {problem}
            </p>
          ) : null}
        </form>
      </Modal>
    </>
  );
}
