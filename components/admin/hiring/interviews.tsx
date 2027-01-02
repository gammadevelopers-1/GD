"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Pencil, Plus, Trash2, Video } from "lucide-react";

import { deleteInterview, saveInterview } from "@/app/(admin)/hiring/actions";
import { QuestionText } from "@/components/admin/hiring/interview-guide";
import {
  Choose,
  ConfirmButton,
  FormField,
  Pills,
} from "@/components/admin/sales/controls";
import {
  Problem,
  SubmitButton,
  ToneBadge,
} from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ApplicationRow, CampaignRow, InterviewRow } from "@/data/hiring";
import { VERDICTS, type Verdict } from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";
import { describeLink } from "@/lib/work/resources";

const VERDICT_TONE: Record<Verdict, "ok" | "warning" | "danger"> = {
  hire: "ok",
  maybe: "warning",
  no: "danger",
};

const VERDICT_LABEL = Object.fromEntries(
  VERDICTS.map((item) => [item.value, item.label]),
) as Record<Verdict, string>;

export function ScoreChip({ score }: { score: number }) {
  return (
    <span className="bg-good-soft text-gd-green-ink inline-flex h-6 shrink-0 items-center rounded-full px-2 text-[12px] font-semibold tabular-nums">
      {score}/10
    </span>
  );
}

// Everyone's scores for one candidate, and the form to add your own.
export function Interviews({
  row,
  campaign,
  canEdit,
  heldOn,
}: {
  row: ApplicationRow;
  campaign: CampaignRow;
  // Runs the campaign: may delete anyone's interview.
  canEdit: boolean;
  // The day it was booked for, when there is one.
  heldOn: string | null;
}) {
  const [editing, setEditing] = useState<InterviewRow | "new" | null>(null);
  const canInterview = campaign.mayChange;
  const hidden = row.interviewCount - row.interviews.length;

  if (editing)
    return (
      <InterviewForm
        row={row}
        campaign={campaign}
        interview={editing === "new" ? null : editing}
        heldOn={heldOn}
        onDone={() => setEditing(null)}
      />
    );

  return (
    <div className="space-y-3">
      {hidden > 0 ? (
        <p className="text-muted-foreground text-[13px] leading-5">
          {hidden === 1
            ? "Someone has scored them already."
            : `${hidden} people have scored them already.`}{" "}
          You see it once you add yours, so yours is your own.
        </p>
      ) : null}

      {row.interviews.length ? (
        <ul className="space-y-2">
          {row.interviews.map((item) => (
            <InterviewCard
              key={item.id}
              item={item}
              canDelete={canEdit || (item.mine && canInterview)}
              onEdit={item.mine && canInterview ? () => setEditing(item) : null}
            />
          ))}
        </ul>
      ) : null}

      {canInterview ? (
        <Button
          type="button"
          variant={row.interviews.length ? "outline" : "default"}
          size="lg"
          onClick={() => setEditing("new")}
        >
          <Plus data-icon="inline-start" />
          {row.interviews.length ? "Add another score" : "Score the interview"}
        </Button>
      ) : null}
    </div>
  );
}

function InterviewCard({
  item,
  canDelete,
  onEdit,
}: {
  item: InterviewRow;
  canDelete: boolean;
  onEdit: (() => void) | null;
}) {
  const { pending, save } = useSave();
  return (
    <li className="bg-background border-border space-y-2.5 rounded-xl border px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ScoreChip score={item.score} />
            {item.verdict ? (
              <ToneBadge tone={VERDICT_TONE[item.verdict]}>
                {VERDICT_LABEL[item.verdict]}
              </ToneBadge>
            ) : null}
          </div>
          <p className="text-muted-foreground mt-1 text-[13px] leading-5">
            {item.mine ? "You" : item.interviewerName}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          {onEdit ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Edit your interview"
              onClick={onEdit}
            >
              <Pencil />
            </Button>
          ) : null}
          {canDelete ? (
            <ConfirmButton
              variant="ghost"
              size="icon-sm"
              aria-label="Delete this interview"
              question="Delete this interview?"
              note="Its score, notes and link go. This cannot be undone."
              confirm="Delete"
              pending={pending}
              onConfirm={() =>
                save(() => deleteInterview(item.id), {
                  notice: "Interview deleted",
                  loud: true,
                })
              }
            >
              <Trash2 />
            </ConfirmButton>
          ) : null}
        </div>
      </div>

      {item.notes ? (
        <p className="text-[14px] leading-6 whitespace-pre-wrap">
          {item.notes}
        </p>
      ) : null}

      {item.videoLink ? <VideoLink link={item.videoLink} /> : null}

      {item.answers.length ? (
        <details className="group">
          <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-[13px] select-none">
            Answers ({item.answers.length})
          </summary>
          <ol className="mt-2 space-y-2">
            {item.answers.map((answer, index) => (
              <li
                key={index}
                className="flex items-start justify-between gap-3 text-[13px] leading-5"
              >
                <div className="min-w-0">
                  <p className="font-medium">{answer.question}</p>
                  <p className="text-muted-foreground whitespace-pre-wrap">
                    {answer.note}
                  </p>
                </div>
                {answer.score ? (
                  <span className="shrink-0 tabular-nums">
                    {answer.score}/10
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      {item.transcript ? (
        <details>
          <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-[13px] select-none">
            Transcript
          </summary>
          <p className="bg-muted mt-2 max-h-80 overflow-y-auto rounded-lg px-3 py-2 text-[13px] leading-5 whitespace-pre-wrap">
            {item.transcript}
          </p>
        </details>
      ) : null}
    </li>
  );
}

function VideoLink({ link }: { link: string }) {
  const { label, brand } = describeLink(link);
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="bg-muted hover:bg-secondary inline-flex max-w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors"
    >
      {brand ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logo} alt="" className="size-4 shrink-0" />
      ) : (
        <Video className="text-muted-foreground size-4 shrink-0" />
      )}
      <span className="truncate">
        {brand ? `${label} recording` : `Recording on ${label}`}
      </span>
      <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
    </a>
  );
}

type Answer = { note: string; score: string };

type FormState = {
  score: string;
  verdict: string;
  notes: string;
  videoLink: string;
  // Keyed by the guide question's text, as asked.
  answers: Record<string, Answer>;
};

const NONE: Answer = { note: "", score: "" };

const today = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const draftKey = (applicationId: string) =>
  `gd-hiring-interview:${applicationId}`;

function startOf(interview: InterviewRow | null): FormState {
  return {
    score: interview ? String(interview.score) : "",
    verdict: interview?.verdict ?? "",
    notes: interview?.notes ?? "",
    videoLink: interview?.videoLink ?? "",
    answers: Object.fromEntries(
      (interview?.answers ?? []).map((item) => [
        item.question,
        { note: item.note, score: item.score ? String(item.score) : "" },
      ]),
    ),
  };
}

// Drafts from before per question scores kept only the note.
const answersOf = (kept: Record<string, Answer | string> = {}) =>
  Object.fromEntries(
    Object.entries(kept).map(([question, value]) => [
      question,
      typeof value === "string" ? { note: value, score: "" } : value,
    ]),
  );

const hasContent = (form: FormState) =>
  Boolean(
    form.score ||
    form.verdict ||
    form.notes.trim() ||
    form.videoLink.trim() ||
    Object.values(form.answers).some((item) => item.note.trim() || item.score),
  );

const TEN = Array.from({ length: 10 }, (_, index) => ({
  value: String(index + 1),
  label: String(index + 1),
}));

function InterviewForm({
  row,
  campaign,
  interview,
  heldOn,
  onDone,
}: {
  row: ApplicationRow;
  campaign: CampaignRow;
  interview: InterviewRow | null;
  heldOn: string | null;
  onDone: () => void;
}) {
  // A new one is kept on this device while it is written, so notes typed
  // during the call survive a reload. The form only opens after a click, so
  // the browser is always there to read from.
  const [form, setForm] = useState<FormState>(() => {
    const fresh = startOf(interview);
    if (interview) return fresh;
    try {
      const saved = window.localStorage.getItem(draftKey(row.id));
      if (!saved) return fresh;
      const draft = JSON.parse(saved);
      return { ...fresh, ...draft, answers: answersOf(draft.answers) };
    } catch {
      return fresh;
    }
  });
  const { pending, problem, save } = useSave();
  const guide = campaign.interviewGuide;
  const hasGuide = Boolean(guide.length || campaign.interviewProcess);

  useEffect(() => {
    if (interview) return;
    try {
      if (hasContent(form))
        window.localStorage.setItem(draftKey(row.id), JSON.stringify(form));
    } catch {}
  }, [form, interview, row.id]);

  const set = (patch: Partial<FormState>) =>
    setForm((current) => ({ ...current, ...patch }));
  const answer = (question: string, patch: Partial<Answer>) =>
    setForm((current) => ({
      ...current,
      answers: {
        ...current.answers,
        [question]: { ...NONE, ...current.answers[question], ...patch },
      },
    }));

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            saveInterview(row.id, interview?.id ?? null, {
              heldOn:
                interview?.heldOn ??
                (heldOn && heldOn <= today() ? heldOn : today()),
              score: Number(form.score),
              verdict: (form.verdict as Verdict) || null,
              notes: form.notes,
              videoLink: form.videoLink,
              transcript: interview?.transcript ?? "",
              answers: Object.entries(form.answers).map(
                ([question, { note, score }]) => ({
                  question,
                  note,
                  score: score ? Number(score) : null,
                }),
              ),
            }),
          {
            notice: "Score saved",
            done: () => {
              if (!interview) {
                try {
                  window.localStorage.removeItem(draftKey(row.id));
                } catch {}
              }
              onDone();
            },
          },
        );
      }}
    >
      <div
        className={cn(
          "grid gap-x-8 gap-y-4",
          hasGuide
            ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
            : "lg:grid-cols-2",
        )}
      >
        {hasGuide ? (
          <div className="min-w-0 space-y-4">
            {" "}
            {campaign.interviewProcess ? (
              <p className="text-muted-foreground text-[13px] leading-5 whitespace-pre-wrap">
                {campaign.interviewProcess}
              </p>
            ) : null}
            {guide.length ? (
              <ol className="divide-border divide-y">
                {guide.map((item, index) => {
                  const given = form.answers[item.question] ?? NONE;
                  return (
                    <li
                      key={item.id}
                      className="grid grid-cols-[1.5rem_minmax(0,1fr)] py-3 first:pt-0"
                    >
                      <span className="text-muted-foreground text-[14px] leading-6 tabular-nums">
                        {index + 1}
                      </span>
                      <div className="min-w-0 space-y-2">
                        <QuestionText item={item} />
                        <div className="grid grid-cols-[minmax(0,1fr)_5.25rem] gap-2">
                          <Input
                            aria-label={`Their answer to question ${index + 1}`}
                            value={given.note}
                            onChange={(event) =>
                              answer(item.question, {
                                note: event.target.value,
                              })
                            }
                            placeholder="Their answer in a word"
                            maxLength={2000}
                            className="h-9 md:h-8"
                          />
                          <Choose
                            label={`Score for question ${index + 1}`}
                            value={given.score}
                            onChange={(score) =>
                              answer(item.question, { score })
                            }
                            options={[{ value: "", label: "Score" }, ...TEN]}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </div>
        ) : null}
        <div className={cn("min-w-0", hasGuide ? "space-y-4" : "contents")}>
          <div className="space-y-4">
            {" "}
            <FormField label="Overall score out of 10">
              <Pills
                label="Overall score out of 10"
                value={form.score}
                onChange={(value) => set({ score: value })}
                options={TEN}
              />
            </FormField>
            <FormField label="Verdict">
              <Pills
                label="Verdict"
                optional
                value={form.verdict}
                onChange={(value) => set({ verdict: value })}
                options={VERDICTS.map((item) => ({
                  value: item.value,
                  label: item.label,
                }))}
              />
            </FormField>
          </div>
          <div className="space-y-4">
            {" "}
            <FormField label="How it went" htmlFor="interview-notes">
              <Textarea
                id="interview-notes"
                value={form.notes}
                onChange={(event) => set({ notes: event.target.value })}
                maxLength={10000}
                rows={3}
                className="min-h-20"
              />
            </FormField>
            <FormField label="Recording link" htmlFor="interview-video">
              <Input
                id="interview-video"
                value={form.videoLink}
                onChange={(event) => set({ videoLink: event.target.value })}
                placeholder="https://kutshot.com/…"
                maxLength={1000}
                className="h-9 md:h-8"
              />
            </FormField>
          </div>
        </div>
      </div>
      {problem ? <Problem>{problem.message}</Problem> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <SubmitButton pending={pending}>Save score</SubmitButton>
      </div>
    </form>
  );
}
