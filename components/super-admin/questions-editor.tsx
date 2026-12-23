"use client";

import { useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { saveQuestions } from "@/app/(super-admin)/super-admin/actions";
import { ConfirmAction } from "@/components/admin/projects/modal";
import { QuestionFields } from "@/components/booking/question-fields";
import { FormSelect } from "@/components/common/form-select";
import { Field, PanelTitle, Pill } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PANEL } from "@/lib/admin-ui";
import {
  hasOptions,
  QUESTION_KIND_LABEL,
  QUESTION_KINDS,
  QUESTION_LIMITS,
  type AnswerDraft,
  type BookingQuestion,
  type QuestionKind,
} from "@/lib/booking/questions";
import { parseQuestions } from "@/lib/booking/validate";
import { cn } from "@/lib/utils";

export function QuestionsEditor({
  questions,
}: {
  questions: BookingQuestion[];
}) {
  const [list, setList] = useState(questions);
  const [saved, setSaved] = useState(() => JSON.stringify(questions));
  const [editing, setEditing] = useState<string | null>(null);
  const [preview, setPreview] = useState<AnswerDraft>({});
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(list) !== saved;

  const edit = (id: string, change: Partial<BookingQuestion>) =>
    setList((current) =>
      current.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );

  function move(index: number, by: -1 | 1) {
    setList((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });
  }

  function add() {
    const id = crypto.randomUUID();
    setList((current) => [
      ...current,
      {
        id,
        kind: "short_text",
        label: "",
        hint: "",
        placeholder: "",
        options: [],
        required: false,
        visible: true,
        core: null,
      },
    ]);
    setEditing(id);
  }

  function save() {
    const checked = parseQuestions(list);
    if (!checked.ok) return void toast.error(checked.error);
    startTransition(async () => {
      try {
        const result = await saveQuestions(checked.value);
        if (!result.ok) return void toast.error(result.message);
        toast.success(result.message);
        setList(checked.value);
        setSaved(JSON.stringify(checked.value));
        setEditing(null);
      } catch {
        toast.error("That did not save. Please try again.");
      }
    });
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
      <section className={cn(PANEL, "p-5")}>
        <PanelTitle title="Questions before booking">
          {dirty ? (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="admin-secondary"
                size="admin"
                disabled={pending}
                onClick={() => {
                  setList(JSON.parse(saved));
                  setEditing(null);
                }}
              >
                Undo
              </Button>
              <Button
                type="button"
                variant="admin-cta"
                size="admin"
                data-button-fill
                disabled={pending}
                onClick={save}
              >
                {pending ? <Loader2 className="animate-spin" /> : null}
                <span>Save questions</span>
              </Button>
            </div>
          ) : null}
        </PanelTitle>

        <ol className="space-y-2">
          {list.map((question, index) => {
            const open = editing === question.id;
            return (
              <li
                key={question.id}
                className="rounded-[14px] border border-black/[0.07] bg-white"
              >
                <div className="flex items-center gap-2 p-2.5">
                  <div className="flex shrink-0 flex-col">
                    <Button
                      type="button"
                      variant="admin-icon"
                      size="none"
                      aria-label={`Move "${question.label}" up`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      className="h-5 text-black/55 disabled:opacity-25"
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="admin-icon"
                      size="none"
                      aria-label={`Move "${question.label}" down`}
                      disabled={index === list.length - 1}
                      onClick={() => move(index, 1)}
                      className="h-5 text-black/55 disabled:opacity-25"
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                  </div>
                  <div
                    className={cn(
                      "min-w-0 flex-1",
                      !question.visible && "opacity-50",
                    )}
                  >
                    <p className="truncate text-[13.5px] font-medium">
                      {question.label || "New question"}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-black/55">
                      {QUESTION_KIND_LABEL[question.kind]}
                      {question.required ? ", required" : ""}
                      {question.core ? (
                        <Lock
                          aria-label="Always asked"
                          className="size-3 text-black/55"
                        />
                      ) : null}
                    </p>
                  </div>
                  {question.visible ? null : <Pill tone="muted">Hidden</Pill>}
                  <div className="flex shrink-0 items-center">
                    {question.core ? null : (
                      <Button
                        type="button"
                        variant="admin-icon"
                        size="none"
                        aria-label={
                          question.visible
                            ? `Hide "${question.label}"`
                            : `Show "${question.label}"`
                        }
                        onClick={() =>
                          edit(question.id, { visible: !question.visible })
                        }
                      >
                        {question.visible ? (
                          <Eye className="size-4" />
                        ) : (
                          <EyeOff className="size-4" />
                        )}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="admin-icon"
                      size="none"
                      aria-label={`Edit "${question.label}"`}
                      aria-expanded={open}
                      onClick={() => setEditing(open ? null : question.id)}
                      className="aria-expanded:bg-black/[0.06] aria-expanded:text-black"
                    >
                      <Pencil className="size-4" />
                    </Button>
                    {question.core ? null : (
                      <ConfirmAction
                        label={
                          <>
                            <Trash2 className="size-4" />
                            <span className="sr-only">
                              Delete &quot;{question.label}&quot;
                            </span>
                          </>
                        }
                        confirmLabel="Delete question"
                        question={`"${question.label || "New question"}" will not be asked any more. Answers you already have stay on the old meetings.`}
                        className="grid size-7 place-items-center rounded-lg text-black/55 hover:bg-red-50 hover:text-red-700"
                        onConfirm={() =>
                          setList((current) =>
                            current.filter((item) => item.id !== question.id),
                          )
                        }
                      />
                    )}
                  </div>
                </div>
                {open ? (
                  <QuestionForm
                    question={question}
                    onChange={(change) => edit(question.id, change)}
                  />
                ) : null}
              </li>
            );
          })}
        </ol>

        {list.length < QUESTION_LIMITS.count ? (
          <Button
            type="button"
            variant="admin-dashed"
            size="none"
            onClick={add}
            className="mt-2 rounded-[14px] py-3"
          >
            <Plus className="size-4" />
            Add a question
          </Button>
        ) : null}
      </section>

      <section className="border-line rounded-[20px] border bg-white p-5 sm:p-6 xl:sticky xl:top-20">
        <PanelTitle title="Preview" />
        <QuestionFields
          questions={list
            .filter((question) => question.visible)
            .map((question) => ({
              ...question,
              label: question.label || "New question",
            }))}
          draft={preview}
          errors={{}}
          onChange={(id, value) =>
            setPreview((current) => ({ ...current, [id]: value }))
          }
        />
      </section>
    </div>
  );
}

function QuestionForm({
  question,
  onChange,
}: {
  question: BookingQuestion;
  onChange: (change: Partial<BookingQuestion>) => void;
}) {
  const id = (name: string) => `${name}-${question.id}`;
  const typed = !hasOptions(question.kind) && question.kind !== "yes_no";

  return (
    <div className="grid gap-4 border-t border-black/[0.07] p-4 sm:grid-cols-2">
      <Field
        label="Question"
        htmlFor={id("label")}
        className={question.core ? "sm:col-span-2" : undefined}
      >
        <Input
          id={id("label")}
          variant="admin"
          autoFocus={!question.label}
          maxLength={QUESTION_LIMITS.label}
          value={question.label}
          onChange={(event) => onChange({ label: event.target.value })}
          className="h-10 md:h-8"
        />
      </Field>
      {question.core ? null : (
        <Field label="Answer type" htmlFor={id("kind")}>
          <FormSelect
            id={id("kind")}
            value={question.kind}
            onValueChange={(value) => {
              const kind = value as QuestionKind;
              onChange({
                kind,
                options:
                  hasOptions(kind) && question.options.length < 2
                    ? ["Option 1", "Option 2"]
                    : question.options,
              });
            }}
            options={QUESTION_KINDS.map((kind) => ({
              value: kind,
              label: QUESTION_KIND_LABEL[kind],
            }))}
            triggerClassName="h-10 md:h-8 w-full rounded-xl border-black/[0.09] bg-white px-3"
          />
        </Field>
      )}

      {hasOptions(question.kind) ? (
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-[12px] font-medium text-black/65">
            Options
          </p>
          <ul className="space-y-2">
            {question.options.map((option, index) => (
              <li key={index} className="flex items-center gap-2">
                <Input
                  variant="admin"
                  aria-label={`Option ${index + 1}`}
                  maxLength={QUESTION_LIMITS.option}
                  value={option}
                  onChange={(event) =>
                    onChange({
                      options: question.options.map((item, at) =>
                        at === index ? event.target.value : item,
                      ),
                    })
                  }
                  className="h-9 md:h-8"
                />
                <Button
                  type="button"
                  variant="admin-icon-danger"
                  size="none"
                  aria-label={`Remove option ${index + 1}`}
                  onClick={() =>
                    onChange({
                      options: question.options.filter((_, at) => at !== index),
                    })
                  }
                >
                  <X className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
          {question.options.length < QUESTION_LIMITS.options ? (
            <Button
              type="button"
              variant="admin-ghost"
              size="admin-sm"
              onClick={() => onChange({ options: [...question.options, ""] })}
              className="mt-2 -ml-2.5"
            >
              <Plus />
              Add option
            </Button>
          ) : null}
        </div>
      ) : null}

      {typed || question.kind === "dropdown" ? (
        <Field label="Example inside the box" htmlFor={id("placeholder")}>
          <Input
            id={id("placeholder")}
            variant="admin"
            maxLength={QUESTION_LIMITS.placeholder}
            value={question.placeholder}
            onChange={(event) => onChange({ placeholder: event.target.value })}
            className="h-10 md:h-8"
          />
        </Field>
      ) : null}
      <Field label="Small note under it" htmlFor={id("hint")}>
        <Input
          id={id("hint")}
          variant="admin"
          maxLength={QUESTION_LIMITS.hint}
          value={question.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          className="h-10 md:h-8"
        />
      </Field>
      {question.core ? null : (
        <label
          htmlFor={id("required")}
          className="flex items-center gap-3 text-[13px] font-medium sm:col-span-2"
        >
          <Switch
            id={id("required")}
            size="sm"
            checked={question.required}
            onCheckedChange={(required) => onChange({ required })}
          />
          They must answer this
        </label>
      )}
    </div>
  );
}
