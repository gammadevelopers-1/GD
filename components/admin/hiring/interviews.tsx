"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Pencil, Plus, Trash2, Video } from "lucide-react";

import { deleteInterview, saveInterview } from "@/app/(admin)/hiring/actions";
import {
  ConfirmButton,
  DatePicker,
  FormField,
  Pills,
} from "@/components/admin/sales/controls";
import { ToneBadge } from "@/components/admin/sales/parts";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ApplicationRow, CampaignRow, InterviewRow } from "@/data/hiring";
import { VERDICTS, type Verdict } from "@/lib/hiring/fields";
import { describeLink } from "@/lib/work/resources";

const VERDICT_TONE: Record<Verdict, "ok" | "warning" | "danger"> = {
  hire: "ok",
  maybe: "warning",
  no: "danger",
};

const VERDICT_LABEL = Object.fromEntries(
  VERDICTS.map((item) => [item.value, item.label]),
) as Record<Verdict, string>;

const day = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function ScoreChip({ score }: { score: number }) {
  return (
    <span className="bg-good-soft text-gd-green-ink inline-flex h-6 shrink-0 items-center rounded-full px-2 text-[12px] font-semibold tabular-nums">
      {score}/10
    </span>
  );
}

// The interviews part of an applicant: the list, and the form to add one.
export function Interviews({
  row,
  campaign,
  canEdit,
  onFormOpen,
}: {
  row: ApplicationRow;
  campaign: CampaignRow;
  // Runs the campaign: may delete anyone's interview.
  canEdit: boolean;
  // Tells the dialog when the form takes over, so it hides the rest.
  onFormOpen: (open: boolean) => void;
}) {
  const [editing, setEditing] = useState<InterviewRow | "new" | null>(null);
  const canInterview = campaign.mayChange;
  const hidden = row.interviewCount - row.interviews.length;
  const open = (value: InterviewRow | "new" | null) => {
    setEditing(value);
    onFormOpen(Boolean(value));
  };

  if (editing) {
    return (
      <InterviewForm
        row={row}
        campaign={campaign}
        interview={editing === "new" ? null : editing}
        onDone={() => open(null)}
      />
    );
  }

  if (!canInterview && !row.interviews.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <p className="text-[15px] leading-6 font-medium">Interviews</p>
          {row.averageScore !== null ? (
            <ScoreChip score={row.averageScore} />
          ) : null}
        </div>
        {canInterview ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => open("new")}
          >
            <Plus data-icon="inline-start" />
            Add interview
          </Button>
        ) : null}
      </div>

      {hidden > 0 ? (
        <p className="text-muted-foreground bg-muted rounded-xl px-4 py-3 text-[13px] leading-5">
          {hidden === 1
            ? "Someone has interviewed them already."
            : `${hidden} people have interviewed them already.`}{" "}
          You see their scores and notes once you add yours, so yours is your
          own.
        </p>
      ) : null}

      {row.interviews.length ? (
        <ul className="space-y-2.5">
          {row.interviews.map((item) => (
            <InterviewCard
              key={item.id}
              item={item}
              canDelete={canEdit || (item.mine && canInterview)}
              onEdit={item.mine && canInterview ? () => open(item) : null}
            />
          ))}
        </ul>
      ) : canInterview && hidden <= 0 ? (
        <p className="text-muted-foreground text-[13px] leading-5">
          No interviews yet. After the call, add the score, your notes and the
          recording.
        </p>
      ) : null}
    </section>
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
    <li className="bg-muted space-y-3 rounded-xl px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ScoreChip score={item.score} />
            <ToneBadge tone={VERDICT_TONE[item.verdict]}>
              {VERDICT_LABEL[item.verdict]}
            </ToneBadge>
          </div>
          <p className="text-muted-foreground mt-1 text-[13px] leading-5">
            {item.mine ? "You" : item.interviewerName} · {day(item.heldOn)}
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
              note="Its score, notes, link and transcript go. This cannot be undone."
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
            Notes per question ({item.answers.length})
          </summary>
          <ol className="mt-2 space-y-2">
            {item.answers.map((answer, index) => (
              <li key={index} className="text-[13px] leading-5">
                <p className="font-medium">{answer.question}</p>
                <p className="text-muted-foreground whitespace-pre-wrap">
                  {answer.note}
                </p>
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
          <p className="bg-background mt-2 max-h-80 overflow-y-auto rounded-lg px-3 py-2 text-[13px] leading-5 whitespace-pre-wrap">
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
      className="bg-background hover:bg-secondary inline-flex max-w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors"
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

type FormState = {
  heldOn: string;
  score: string;
  verdict: string;
  notes: string;
  videoLink: string;
  transcript: string;
  // Keyed by the guide question's text, as asked.
  answers: Record<string, string>;
};

const today = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const draftKey = (applicationId: string) =>
  `gd-hiring-interview:${applicationId}`;

function startOf(interview: InterviewRow | null): FormState {
  return {
    heldOn: interview?.heldOn ?? today(),
    score: interview ? String(interview.score) : "",
    verdict: interview?.verdict ?? "",
    notes: interview?.notes ?? "",
    videoLink: interview?.videoLink ?? "",
    transcript: interview?.transcript ?? "",
    answers: Object.fromEntries(
      (interview?.answers ?? []).map((item) => [item.question, item.note]),
    ),
  };
}

const hasContent = (form: FormState) =>
  Boolean(
    form.score ||
    form.verdict ||
    form.notes.trim() ||
    form.videoLink.trim() ||
    form.transcript.trim() ||
    Object.values(form.answers).some((note) => note.trim()),
  );

function InterviewForm({
  row,
  campaign,
  interview,
  onDone,
}: {
  row: ApplicationRow;
  campaign: CampaignRow;
  interview: InterviewRow | null;
  onDone: () => void;
}) {
  // A new interview is kept on this device while it is written, so notes
  // typed during the call survive a closed dialog or a reload. The form only
  // opens after a click, so the browser is always there to read from.
  const [start] = useState(() => {
    if (interview || typeof window === "undefined")
      return { form: startOf(interview), restored: false };
    try {
      const saved = window.localStorage.getItem(draftKey(row.id));
      const draft: FormState | null = saved
        ? { ...startOf(null), ...JSON.parse(saved) }
        : null;
      if (draft && hasContent(draft)) return { form: draft, restored: true };
    } catch {}
    return { form: startOf(null), restored: false };
  });
  const [form, setForm] = useState<FormState>(start.form);
  const restored = start.restored;
  const { pending, problem, save } = useSave();
  const guide = campaign.interviewGuide;

  useEffect(() => {
    if (interview) return;
    try {
      if (hasContent(form))
        window.localStorage.setItem(draftKey(row.id), JSON.stringify(form));
    } catch {}
  }, [form, interview, row.id]);

  const set = (patch: Partial<FormState>) =>
    setForm((current) => ({ ...current, ...patch }));

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            saveInterview(row.id, interview?.id ?? null, {
              heldOn: form.heldOn,
              score: Number(form.score),
              verdict: form.verdict as Verdict,
              notes: form.notes,
              videoLink: form.videoLink,
              transcript: form.transcript,
              answers: Object.entries(form.answers).map(([question, note]) => ({
                question,
                note,
              })),
            }),
          {
            notice: interview ? "Interview saved" : "Interview added",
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
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] leading-6 font-medium">
          {interview ? "Your interview" : "New interview"}
        </p>
        {restored ? (
          <p className="text-muted-foreground text-[12px]">
            Picked up where you left off
          </p>
        ) : null}
      </div>

      {campaign.interviewProcess ? (
        <p className="bg-muted text-muted-foreground rounded-xl px-4 py-3 text-[13px] leading-5 whitespace-pre-wrap">
          {campaign.interviewProcess}
        </p>
      ) : null}

      {guide.length ? (
        <ol className="space-y-2.5">
          {guide.map((item, index) => (
            <li key={item.id} className="bg-muted space-y-2 rounded-xl p-3">
              <div>
                <p className="text-[14px] leading-6 font-medium">
                  <span className="text-muted-foreground mr-2 tabular-nums">
                    {index + 1}.
                  </span>
                  {item.question}
                </p>
                {item.answer ? (
                  <p className="text-muted-foreground text-[13px] leading-5 whitespace-pre-wrap">
                    <span className="text-foreground/80 font-medium">
                      Good answer:{" "}
                    </span>
                    {item.answer}
                  </p>
                ) : null}
              </div>
              <Textarea
                aria-label={`Your notes on question ${index + 1}`}
                value={form.answers[item.question] ?? ""}
                onChange={(event) =>
                  set({
                    answers: {
                      ...form.answers,
                      [item.question]: event.target.value,
                    },
                  })
                }
                placeholder="What they said"
                maxLength={2000}
                rows={2}
                className="bg-background min-h-14"
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground text-[13px] leading-5">
          This campaign has no interview guide yet.
        </p>
      )}

      <div className="grid gap-3.5 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <FormField label="Day">
          <DatePicker
            label="Day of the interview"
            value={form.heldOn}
            to={today()}
            onChange={(value) => set({ heldOn: value })}
          />
        </FormField>
        <FormField label="Verdict">
          <Pills
            label="Verdict"
            value={form.verdict}
            onChange={(value) => set({ verdict: value })}
            options={VERDICTS.map((item) => ({
              value: item.value,
              label: item.label,
            }))}
          />
        </FormField>
      </div>

      <FormField label="Score out of 10">
        <Pills
          label="Score out of 10"
          value={form.score}
          onChange={(value) => set({ score: value })}
          options={Array.from({ length: 10 }, (_, index) => ({
            value: String(index + 1),
            label: String(index + 1),
          }))}
        />
      </FormField>

      <FormField label="Notes" htmlFor="interview-notes">
        <Textarea
          id="interview-notes"
          value={form.notes}
          onChange={(event) => set({ notes: event.target.value })}
          placeholder="How it went, strengths, worries, what to check next"
          maxLength={10000}
          rows={4}
          className="min-h-24"
        />
      </FormField>

      <FormField label="Recording link" htmlFor="interview-video">
        <Input
          id="interview-video"
          value={form.videoLink}
          onChange={(event) => set({ videoLink: event.target.value })}
          placeholder="https://kutshot.com/…"
          maxLength={1000}
          inputMode="url"
          className="h-9 md:h-8"
        />
      </FormField>

      <FormField label="Transcript" htmlFor="interview-transcript">
        <Textarea
          id="interview-transcript"
          value={form.transcript}
          onChange={(event) => set({ transcript: event.target.value })}
          placeholder="Paste the transcript of the meeting"
          maxLength={200000}
          rows={4}
          className="max-h-[40dvh] min-h-24"
        />
      </FormField>

      <FormEnd
        pending={pending}
        disabled={!form.score || !form.verdict}
        label={interview ? "Save" : "Add interview"}
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
