"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, BookOpenCheck, Plus, X } from "lucide-react";

import { saveInterviewGuide } from "@/app/(admin)/hiring/actions";
import { FormDialog, FormField } from "@/components/admin/sales/controls";
import { Panel } from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignRow } from "@/data/hiring";
import { GUIDE_MAX, type GuideQuestion } from "@/lib/hiring/fields";

// The guide on the campaign page: those who run the campaign write it, and
// Interviewers read it. Applicants never see it.
export function GuidePanel({
  campaign,
  canEdit,
}: {
  campaign: CampaignRow;
  canEdit: boolean;
}) {
  const [reading, setReading] = useState(false);
  const [editing, setEditing] = useState(false);
  const count = campaign.interviewGuide.length;
  const empty = !count && !campaign.interviewProcess;
  if (empty && !canEdit) return null;

  return (
    <Panel soft className="mb-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] leading-6 font-medium">Interview guide</p>
          <p className="text-muted-foreground text-[13px] leading-5">
            {empty
              ? "Write how the interview goes and the questions to ask, with what a good answer sounds like."
              : `${count} ${count === 1 ? "question" : "questions"} with expected answers. Interviewers follow it on each applicant.`}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {empty ? null : (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setReading(true)}
            >
              <BookOpenCheck data-icon="inline-start" />
              Open
            </Button>
          )}
          {canEdit ? (
            <Button
              type="button"
              variant={empty ? "admin-cta" : "outline"}
              size="lg"
              onClick={() => setEditing(true)}
            >
              {empty ? <Plus data-icon="inline-start" /> : null}
              {empty ? "Write the guide" : "Edit"}
            </Button>
          ) : null}
        </div>
      </div>

      <FormDialog
        open={reading}
        onClose={() => setReading(false)}
        title="Interview guide"
        note={campaign.title}
        wide
      >
        {reading ? (
          <GuideView
            process={campaign.interviewProcess}
            questions={campaign.interviewGuide}
          />
        ) : null}
      </FormDialog>

      <FormDialog
        open={editing}
        onClose={() => setEditing(false)}
        title="Interview guide"
        note="Only you and the people you give this campaign see it."
        land
      >
        {editing ? (
          <GuideForm campaign={campaign} onDone={() => setEditing(false)} />
        ) : null}
      </FormDialog>
    </Panel>
  );
}

export function GuideView({
  process,
  questions,
}: {
  process: string;
  questions: GuideQuestion[];
}) {
  return (
    <div className="space-y-5">
      {process ? (
        <div>
          <p className="text-muted-foreground mb-1.5 text-[13px]">
            How it goes
          </p>
          <p className="bg-muted rounded-xl px-4 py-3 text-[14px] leading-6 whitespace-pre-wrap">
            {process}
          </p>
        </div>
      ) : null}
      {questions.length ? (
        <ol className="space-y-3">
          {questions.map((item, index) => (
            <li key={item.id} className="bg-muted rounded-xl px-4 py-3">
              <p className="text-[14px] leading-6 font-medium">
                <span className="text-muted-foreground mr-2 tabular-nums">
                  {index + 1}.
                </span>
                {item.question}
              </p>
              {item.answer ? (
                <p className="text-muted-foreground mt-1 text-[13px] leading-5 whitespace-pre-wrap">
                  <span className="text-foreground/80 font-medium">
                    Good answer:{" "}
                  </span>
                  {item.answer}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

type Draft = GuideQuestion;

const blank = (): Draft => ({
  id: crypto.randomUUID(),
  question: "",
  answer: "",
});

function GuideForm({
  campaign,
  onDone,
}: {
  campaign: CampaignRow;
  onDone: () => void;
}) {
  const [process, setProcess] = useState(campaign.interviewProcess);
  const [items, setItems] = useState<Draft[]>(
    campaign.interviewGuide.length ? campaign.interviewGuide : [blank()],
  );
  const { pending, problem, save } = useSave();

  const change = (id: string, patch: Partial<Draft>) =>
    setItems((list) =>
      list.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  const move = (index: number, by: number) =>
    setItems((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () => saveInterviewGuide(campaign.id, { process, questions: items }),
          { notice: "Guide saved", done: onDone },
        );
      }}
    >
      <FormField label="How the interview goes" htmlFor="guide-process">
        <Textarea
          id="guide-process"
          value={process}
          onChange={(event) => setProcess(event.target.value)}
          placeholder={
            "30 minute video call. Start with a short intro of Gamma, then the questions below. Leave 5 minutes for their questions. Record it on Kutshot."
          }
          maxLength={4000}
          rows={3}
          className="min-h-20"
        />
      </FormField>

      <div className="space-y-2.5">
        <p className="text-[13px] font-medium">Questions</p>
        <ol className="space-y-2.5">
          {items.map((item, index) => (
            <li
              key={item.id}
              className="bg-muted grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-2 gap-y-2 rounded-xl p-3"
            >
              <span className="text-muted-foreground pt-1.5 text-[13px] tabular-nums">
                {index + 1}.
              </span>
              <div className="space-y-2">
                <Input
                  aria-label={`Question ${index + 1}`}
                  value={item.question}
                  onChange={(event) =>
                    change(item.id, { question: event.target.value })
                  }
                  placeholder="Walk me through a piece you made with AI. Which tools, and why?"
                  maxLength={500}
                  className="bg-background h-9 md:h-8"
                />
                <Textarea
                  aria-label={`Good answer to question ${index + 1}`}
                  value={item.answer}
                  onChange={(event) =>
                    change(item.id, { answer: event.target.value })
                  }
                  placeholder="What a good answer sounds like"
                  maxLength={2000}
                  rows={2}
                  className="bg-background min-h-14"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Move down"
                  disabled={index === items.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove question ${index + 1}`}
                  onClick={() =>
                    setItems((list) => list.filter((row) => row.id !== item.id))
                  }
                >
                  <X />
                </Button>
              </div>
            </li>
          ))}
        </ol>
        {items.length < GUIDE_MAX ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setItems((list) => [...list, blank()])}
          >
            <Plus data-icon="inline-start" />
            Add question
          </Button>
        ) : null}
      </div>

      <FormEnd
        pending={pending}
        label="Save guide"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
