"use client";

import { useState } from "react";
import { BookOpenCheck, Pencil, Plus } from "lucide-react";

import { saveInterviewGuide } from "@/app/(admin)/hiring/actions";
import { SortableList, SortableRow } from "@/components/admin/hiring/sortable";
import { Blank, Problem, SubmitButton } from "@/components/admin/sales/parts";
import { FormField } from "@/components/admin/sales/controls";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignRow } from "@/data/hiring";
import { GUIDE_MAX, type GuideQuestion } from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";

// Those who run the campaign write the questions and their right answers,
// and Interviewers read them. Applicants never see any of it.
export function GuideTab({
  campaign,
  canEdit,
}: {
  campaign: CampaignRow;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { interviewProcess: process, interviewGuide: questions } = campaign;

  if (editing)
    return <GuideForm campaign={campaign} onDone={() => setEditing(false)} />;

  if (!questions.length && !process)
    return (
      <Blank
        icon={BookOpenCheck}
        title="No interview guide yet"
        text={
          canEdit
            ? "Write the questions to ask and the right answer to each. Interviewers see them while they score."
            : "The questions to ask show up here once they are written."
        }
        action={
          canEdit ? (
            <Button
              type="button"
              variant="admin-cta"
              size="lg"
              onClick={() => setEditing(true)}
            >
              Write the guide
            </Button>
          ) : null
        }
      />
    );

  const edit = canEdit ? (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="shrink-0"
      onClick={() => setEditing(true)}
    >
      <Pencil data-icon="inline-start" />
      Edit guide
    </Button>
  ) : null;

  return (
    <div className="space-y-8">
      {process ? (
        <section>
          <Heading title="How it goes" action={edit} />
          <p className="bg-muted rounded-2xl px-4 py-3.5 text-[14px] leading-6 whitespace-pre-wrap sm:px-5">
            {process}
          </p>
        </section>
      ) : null}
      {questions.length ? (
        <section>
          <Heading title="Questions" action={process ? null : edit} />
          <ol className="space-y-1.5">
            {questions.map((item, index) => (
              <li
                key={item.id}
                className="bg-muted grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 gap-y-2.5 rounded-2xl px-4 py-3.5 sm:px-5 lg:grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1fr)] lg:gap-x-4"
              >
                <span className="text-muted-foreground text-[14px] leading-6 tabular-nums">
                  {index + 1}
                </span>
                <p className="text-[15px] leading-6 font-medium break-words">
                  {item.question}
                </p>
                <div className="lg:border-border max-lg:col-start-2 lg:border-l lg:pl-5">
                  <p className="text-gd-green-ink text-[13px] leading-5 font-medium">
                    Right answer
                  </p>
                  <p className="text-[14px] leading-6 break-words whitespace-pre-wrap">
                    {item.answer || "Not written yet"}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

function Heading({
  title,
  action,
}: {
  title: string;
  action: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex min-h-9 items-center justify-between gap-4 md:min-h-8">
      <h2 className="text-[15px] leading-6 font-medium">{title}</h2>
      {action}
    </div>
  );
}

export function QuestionText({ item }: { item: GuideQuestion }) {
  return (
    <div className="min-w-0">
      <p className="text-[14px] leading-6 font-medium">{item.question}</p>
      {item.answer ? (
        <p className="text-muted-foreground mt-0.5 text-[13px] leading-5 whitespace-pre-wrap">
          <span className="text-gd-green-ink font-medium">Right answer: </span>
          {item.answer}
        </p>
      ) : null}
    </div>
  );
}

const blank = (): GuideQuestion => ({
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
  const [items, setItems] = useState<GuideQuestion[]>(
    campaign.interviewGuide.length ? campaign.interviewGuide : [blank()],
  );
  const { pending, problem, save } = useSave();

  const change = (id: string, patch: Partial<GuideQuestion>) =>
    setItems((list) =>
      list.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () => saveInterviewGuide(campaign.id, { process, questions: items }),
          { notice: "Guide saved", done: onDone },
        );
      }}
    >
      <FormField label="How it goes" htmlFor="guide-process" className="mb-6">
        <Textarea
          id="guide-process"
          value={process}
          onChange={(event) => setProcess(event.target.value)}
          placeholder="Start with a short intro of Gamma, then the questions, and leave 5 minutes for theirs."
          maxLength={4000}
          rows={2}
          className="min-h-16"
        />
      </FormField>

      {/* Names the two columns. On a phone each box has its own. */}
      <div
        aria-hidden
        className="mb-2 hidden grid-cols-2 gap-x-3 pr-[3.25rem] pl-[3rem] text-sm font-medium lg:grid"
      >
        <span>Question</span>
        <span>Right answer</span>
      </div>
      <SortableList id="guide" items={items} onMove={setItems}>
        {(item, index) => (
          <SortableRow
            key={item.id}
            id={item.id}
            number={index + 1}
            onRemove={() =>
              setItems((list) => list.filter((row) => row.id !== item.id))
            }
          >
            <QuestionFields
              item={item}
              number={index + 1}
              onChange={(patch) => change(item.id, patch)}
            />
          </SortableRow>
        )}
      </SortableList>

      {items.length < GUIDE_MAX ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="mt-2"
          onClick={() => setItems((list) => [...list, blank()])}
        >
          <Plus data-icon="inline-start" />
          Add question
        </Button>
      ) : null}

      {problem ? <Problem className="mt-4">{problem.message}</Problem> : null}
      <div className="bg-background sticky bottom-0 mt-4 flex justify-end gap-2 py-3">
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <SubmitButton pending={pending}>Save guide</SubmitButton>
      </div>
    </form>
  );
}

const FIELD = "bg-background min-h-9 resize-none py-1.5 md:min-h-8 md:py-1";

function QuestionFields({
  item,
  number,
  onChange,
}: {
  item: GuideQuestion;
  number: number;
  onChange: (patch: Partial<GuideQuestion>) => void;
}) {
  return (
    <div className="grid min-w-0 items-start gap-x-3 gap-y-1.5 lg:grid-cols-2">
      <Textarea
        aria-label={`Question ${number}`}
        value={item.question}
        onChange={(event) => onChange({ question: event.target.value })}
        placeholder="Question"
        maxLength={500}
        rows={1}
        className={cn(FIELD, "font-medium")}
      />
      <span
        aria-hidden
        className="text-gd-green-ink mt-1 text-[13px] leading-5 font-medium lg:hidden"
      >
        Right answer
      </span>
      <Textarea
        aria-label={`Right answer to question ${number}`}
        value={item.answer}
        onChange={(event) => onChange({ answer: event.target.value })}
        placeholder="What a good answer says"
        maxLength={2000}
        rows={1}
        className={FIELD}
      />
    </div>
  );
}
