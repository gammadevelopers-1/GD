"use client";

import { useState } from "react";
import { BookOpenCheck, Plus } from "lucide-react";

import { saveInterviewGuide } from "@/app/(admin)/hiring/actions";
import { SortableList, SortableRow } from "@/components/admin/hiring/sortable";
import { Blank, Problem, SubmitButton } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignRow } from "@/data/hiring";
import { GUIDE_MAX, type GuideQuestion } from "@/lib/hiring/fields";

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

  return (
    <div className="max-w-3xl">
      <div className="mb-4 flex items-start justify-between gap-4">
        <p className="text-[14px] leading-6 whitespace-pre-wrap">{process}</p>
        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="shrink-0"
            onClick={() => setEditing(true)}
          >
            Edit guide
          </Button>
        ) : null}
      </div>
      <ol className="divide-border divide-y">
        {questions.map((item, index) => (
          <li
            key={item.id}
            className="grid grid-cols-[1.5rem_minmax(0,1fr)] py-3.5"
          >
            <span className="text-muted-foreground text-[14px] leading-6 tabular-nums">
              {index + 1}
            </span>
            <QuestionText item={item} />
          </li>
        ))}
      </ol>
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
      className="max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () => saveInterviewGuide(campaign.id, { process, questions: items }),
          { notice: "Guide saved", done: onDone },
        );
      }}
    >
      <Textarea
        aria-label="How the interview goes"
        value={process}
        onChange={(event) => setProcess(event.target.value)}
        placeholder="How the interview goes, like: start with a short intro of Gamma, then the questions, and leave 5 minutes for theirs."
        maxLength={4000}
        rows={2}
        className="mb-4 min-h-16"
      />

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
          variant="ghost"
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
    <div className="min-w-0 space-y-1.5">
      <Input
        aria-label={`Question ${number}`}
        value={item.question}
        onChange={(event) => onChange({ question: event.target.value })}
        placeholder="Question"
        maxLength={500}
        className="bg-background h-9 font-medium md:h-8"
      />
      <Textarea
        aria-label={`Right answer to question ${number}`}
        value={item.answer}
        onChange={(event) => onChange({ answer: event.target.value })}
        placeholder="Right answer"
        maxLength={2000}
        rows={1}
        className="bg-background min-h-9"
      />
    </div>
  );
}
