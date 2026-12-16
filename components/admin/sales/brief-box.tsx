"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { saveBrief } from "@/app/(admin)/sales/actions";
import { RichEditor } from "@/components/admin/projects/rich-editor";
import { Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { PANEL } from "@/lib/admin-ui";
import { briefIsEmpty, type Brief } from "@/lib/sales/brief";
import { cn } from "@/lib/utils";

export function BriefBox({
  meetingId,
  brief,
  template,
}: {
  meetingId: string;
  brief: Brief;
  template: Brief;
}) {
  const [start] = useState(() => (briefIsEmpty(brief) ? template : brief));
  const latest = useRef(start);
  const stored = useRef(JSON.stringify(start));
  const timer = useRef<number | null>(null);
  const [state, setState] = useState<"idle" | "typing" | "saved">("idle");
  const { pending, problem, save } = useSave();

  const commit = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const text = JSON.stringify(latest.current);
    if (text === stored.current) return;
    const blocks = latest.current;
    save(() => saveBrief(meetingId, blocks), {
      done: () => {
        stored.current = text;
        setState("saved");
      },
    });
  }, [meetingId, save]);

  useEffect(() => {
    window.addEventListener("pagehide", commit);
    return () => {
      window.removeEventListener("pagehide", commit);
      commit();
    };
  }, [commit]);

  return (
    <section className={cn(PANEL, "min-w-0 p-4 sm:p-5")}>
      <div className="mb-2.5 flex min-h-7 items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold tracking-[-0.02em]">
          Context
        </h2>
        <span aria-live="polite" className="text-[11.5px] text-black/45">
          {pending ? "Saving" : state === "saved" ? "Saved" : ""}
        </span>
      </div>
      <RichEditor
        initialBlocks={start}
        onChange={(blocks) => {
          latest.current = blocks;
          setState("typing");
          if (timer.current) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(commit, 1500);
        }}
        onBlur={commit}
        placeholder="Who they are, what was said on LinkedIn and what to talk about"
      />
      {problem ? <Problem className="mt-2">{problem.message}</Problem> : null}
    </section>
  );
}
