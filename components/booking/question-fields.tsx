"use client";

import { FormSelect } from "@/components/common/form-select";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  choicesOf,
  type AnswerDraft,
  type AnswerValue,
  type BookingQuestion,
  type QuestionKind,
} from "@/lib/booking/questions";
import { cn } from "@/lib/utils";

const FIELD =
  "h-[52px] w-full rounded-[12px] border bg-white px-4 text-[16px] text-ink outline-none transition-colors duration-200 ease-out placeholder:text-faint hover:border-line-strong focus:border-[rgba(13,119,40,0.55)] sm:text-[15px]";

const CHOICE =
  "text-ink flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[12px] border px-4 py-2.5 text-[15px] transition-colors duration-150";

const choice = (on: boolean) =>
  cn(
    CHOICE,
    on
      ? "border-green-ink bg-green-tint/45"
      : "border-line hover:border-line-strong bg-white",
  );

const WIDE: QuestionKind[] = [
  "long_text",
  "single_choice",
  "multi_choice",
  "yes_no",
];

const INPUT: Partial<
  Record<
    QuestionKind,
    {
      type: string;
      autoComplete?: string;
      inputMode?: "decimal" | "tel" | "url" | "email";
    }
  >
> = {
  email: { type: "email", autoComplete: "email", inputMode: "email" },
  phone: { type: "tel", autoComplete: "tel", inputMode: "tel" },
  url: { type: "text", autoComplete: "url", inputMode: "url" },
  number: { type: "text", inputMode: "decimal" },
};

export function QuestionFields({
  questions,
  draft,
  errors,
  onChange,
}: {
  questions: BookingQuestion[];
  draft: AnswerDraft;
  errors: Record<string, string>;
  onChange: (id: string, value: AnswerValue) => void;
}) {
  return (
    <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">
      {questions.map((question) => (
        <Question
          key={question.id}
          question={question}
          value={draft[question.id]}
          error={errors[question.id]}
          onChange={(value) => onChange(question.id, value)}
        />
      ))}
    </div>
  );
}

function Question({
  question,
  value,
  error,
  onChange,
}: {
  question: BookingQuestion;
  value: AnswerValue | undefined;
  error: string | undefined;
  onChange: (value: AnswerValue) => void;
}) {
  const id = `question-${question.id}`;
  const noteId = `${id}-note`;
  const grouped =
    question.kind === "single_choice" ||
    question.kind === "multi_choice" ||
    question.kind === "yes_no";
  const text = typeof value === "string" ? value : "";
  const list = Array.isArray(value) ? value : [];
  const border = error
    ? "border-[#c2410c] shadow-[0_0_0_3px_rgba(194,65,12,0.12)]"
    : "border-line";
  const described = error || question.hint ? noteId : undefined;

  const label = (
    <>
      {question.label}
      {question.required ? (
        <span aria-hidden className="text-green-ink ml-0.5">
          *
        </span>
      ) : (
        <span className="text-faint ml-1.5 font-normal">optional</span>
      )}
    </>
  );
  const labelClass =
    "text-ink mb-2 block text-[14px] leading-[1.4] font-medium";

  return (
    <div
      data-question={question.id}
      className={cn("min-w-0", WIDE.includes(question.kind) && "sm:col-span-2")}
    >
      {grouped ? (
        <p id={`${id}-label`} className={labelClass}>
          {label}
        </p>
      ) : (
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
      )}

      {question.kind === "long_text" ? (
        <Textarea
          id={id}
          variant="bare"
          rows={4}
          value={text}
          placeholder={question.placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={described}
          onChange={(event) => onChange(event.target.value)}
          className={cn(FIELD, border, "h-auto resize-y py-3.5 leading-[1.6]")}
        />
      ) : question.kind === "dropdown" ? (
        <FormSelect
          id={id}
          value={text}
          onValueChange={onChange}
          ariaLabel={question.label}
          ariaInvalid={Boolean(error)}
          options={[
            {
              value: "",
              label: question.placeholder || "Choose one",
              disabled: question.required,
            },
            ...question.options.map((option) => ({
              value: option,
              label: option,
            })),
          ]}
          triggerClassName={cn(
            FIELD,
            border,
            "justify-between data-[size=default]:h-[52px] dark:bg-white dark:hover:bg-white",
            !text && "text-faint",
          )}
        />
      ) : question.kind === "multi_choice" ? (
        <div
          role="group"
          aria-labelledby={`${id}-label`}
          aria-describedby={described}
          className="grid gap-2.5 sm:grid-cols-2"
        >
          {question.options.map((option) => (
            <label key={option} className={choice(list.includes(option))}>
              <Checkbox
                checked={list.includes(option)}
                onCheckedChange={(checked) =>
                  onChange(
                    checked
                      ? [...list, option]
                      : list.filter((item) => item !== option),
                  )
                }
                className="data-[state=checked]:border-green-ink data-[state=checked]:bg-green-ink size-5 rounded-[6px] data-[state=checked]:text-white"
              />
              {option}
            </label>
          ))}
        </div>
      ) : grouped ? (
        <RadioGroup
          value={text}
          onValueChange={onChange}
          aria-labelledby={`${id}-label`}
          aria-describedby={described}
          className={cn(
            "gap-2.5 sm:grid-cols-2",
            question.kind === "yes_no" && "grid-cols-2",
          )}
        >
          {choicesOf(question).map((option) => (
            <label key={option} className={choice(text === option)}>
              <RadioGroupItem
                value={option}
                className="data-[state=checked]:border-green-ink data-[state=checked]:bg-green-ink size-5"
              />
              {option}
            </label>
          ))}
        </RadioGroup>
      ) : (
        <Input
          id={id}
          variant="bare"
          type={INPUT[question.kind]?.type ?? "text"}
          inputMode={INPUT[question.kind]?.inputMode}
          autoComplete={
            question.core === "name"
              ? "name"
              : INPUT[question.kind]?.autoComplete
          }
          value={text}
          placeholder={question.placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={described}
          onChange={(event) => onChange(event.target.value)}
          className={cn(FIELD, border)}
        />
      )}

      {error ? (
        <p id={noteId} className="mt-2 text-[13px] font-medium text-[#c2410c]">
          {error}
        </p>
      ) : question.hint ? (
        <p id={noteId} className="text-dim mt-2 text-[13px] leading-[1.5]">
          {question.hint}
        </p>
      ) : null}
    </div>
  );
}
