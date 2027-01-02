"use client";

import { useRef, useState, useTransition, type DragEvent } from "react";
import { FileText, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";

import {
  addApplicant,
  startApplicantUpload,
} from "@/app/(admin)/hiring/applicant-actions";
import { Choose, FormField } from "@/components/admin/sales/controls";
import { FormEnd } from "@/components/admin/sales/person-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { putFile } from "@/lib/chat/upload";
import {
  CITIES,
  CV_ACCEPT,
  CV_MAX_LABEL,
  checkCvFile,
  fileSize,
  parseApplication,
  type ApplyInput,
  type ApplyQuestion,
} from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";

// For someone who sent their CV on WhatsApp or anywhere else: the same form
// as the careers page, filled in from the dashboard.

const CITY_OPTIONS = [
  { value: "", label: "Pick a city" },
  ...CITIES.map((city) => ({ value: city, label: city })),
];

const EMPTY: ApplyInput = {
  fullName: "",
  email: "",
  phone: "",
  city: "",
  link: "",
  note: "",
};

export function AddApplicantForm({
  campaignId,
  questions,
  onDone,
}: {
  campaignId: string;
  questions: ApplyQuestion[];
  onDone: () => void;
}) {
  const [value, setValue] = useState<ApplyInput>(EMPTY);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  // The CV already in storage, so a retry after a typo does not upload again.
  const uploaded = useRef<{ file: File; path: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const set = (key: keyof ApplyInput) => (next: string) =>
    setValue((old) => ({ ...old, [key]: next }));

  function pick(next: File | null) {
    setFile(next);
    setProblem(next ? (checkCvFile(next) ?? "") : "");
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) pick(dropped);
  }

  function submit() {
    const parsed = parseApplication(value);
    if (!parsed.ok) return setProblem(parsed.error);
    const fileProblem = file ? checkCvFile(file) : "Attach the CV.";
    if (fileProblem || !file)
      return setProblem(fileProblem ?? "Attach the CV.");
    setProblem("");

    start(async () => {
      try {
        let path =
          uploaded.current?.file === file ? uploaded.current.path : null;
        if (!path) {
          const link = await startApplicantUpload(campaignId, file.size);
          if (!link.ok) return setProblem(link.message);
          setProgress(0);
          await putFile(link.data.url, file, (sent) =>
            setProgress(Math.min(99, Math.round((sent / file.size) * 100))),
          );
          path = link.data.path;
          uploaded.current = { file, path };
        }
        setProgress(null);
        const added = await addApplicant({
          campaignId,
          fields: { ...value },
          answers: questions.map(({ id }) => ({
            id,
            answer: answers[id] ?? "",
          })),
          upload: path,
          fileName: file.name,
        });
        if (!added.ok) {
          // The server may have used the upload up: a retry sends it again.
          uploaded.current = null;
          return setProblem(added.message);
        }
        toast.success(
          added.data.updated
            ? `${parsed.value.fullName} had already applied. Their CV and details are updated.`
            : `${parsed.value.fullName} added`,
        );
        onDone();
      } catch (error) {
        setProgress(null);
        setProblem(
          error instanceof Error
            ? error.message
            : "The server did not answer. Try again.",
        );
      }
    });
  }

  return (
    <form
      className="space-y-3.5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <FormField label="Full name" htmlFor="add-name">
        <Input
          id="add-name"
          value={value.fullName}
          onChange={(event) => set("fullName")(event.target.value)}
          placeholder="Ayesha Khan"
          maxLength={120}
          autoFocus
          className="h-9 md:h-8"
        />
      </FormField>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <FormField label="Email" htmlFor="add-email">
          <Input
            id="add-email"
            type="email"
            value={value.email}
            onChange={(event) => set("email")(event.target.value)}
            placeholder="ayesha@gmail.com"
            maxLength={254}
            className="h-9 md:h-8"
          />
        </FormField>
        <FormField label="Phone (Pakistan)" htmlFor="add-phone">
          <Input
            id="add-phone"
            type="tel"
            value={value.phone}
            onChange={(event) => set("phone")(event.target.value)}
            placeholder="0300 1234567"
            maxLength={40}
            className="h-9 md:h-8"
          />
        </FormField>
        <FormField label="City (Lahore only)" htmlFor="add-city">
          <Choose
            id="add-city"
            label="City"
            value={value.city}
            onChange={set("city")}
            options={CITY_OPTIONS}
          />
        </FormField>
        <FormField label="LinkedIn or portfolio (optional)" htmlFor="add-link">
          <Input
            id="add-link"
            value={value.link}
            onChange={(event) => set("link")(event.target.value)}
            placeholder="linkedin.com/in/ayesha"
            maxLength={300}
            className="h-9 md:h-8"
          />
        </FormField>
      </div>
      {questions.map(({ id, text }) => (
        <FormField
          key={id}
          label={`${text} (optional)`}
          htmlFor={`add-answer-${id}`}
        >
          <Textarea
            id={`add-answer-${id}`}
            value={answers[id] ?? ""}
            onChange={(event) =>
              setAnswers((old) => ({ ...old, [id]: event.target.value }))
            }
            maxLength={3000}
            rows={1}
            className="max-h-[30dvh] min-h-9"
          />
        </FormField>
      ))}
      <FormField label="Note (optional)" htmlFor="add-note">
        <Textarea
          id="add-note"
          value={value.note}
          onChange={(event) => set("note")(event.target.value)}
          placeholder="Anything worth knowing, like where they came from"
          maxLength={3000}
          rows={3}
          className="max-h-[30dvh] min-h-20"
        />
      </FormField>

      <FormField label="CV" htmlFor="add-cv">
        {file ? (
          <div className="bg-muted flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <FileText className="text-muted-foreground size-5 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{file.name}</p>
                <p className="text-muted-foreground text-[12px] tabular-nums">
                  {progress !== null
                    ? `Uploading ${progress}%`
                    : fileSize(file.size)}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove the CV"
              disabled={pending}
              onClick={() => {
                pick(null);
                if (input.current) input.current.value = "";
              }}
            >
              <X />
            </Button>
          </div>
        ) : (
          <label
            htmlFor="add-cv"
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "border-border hover:bg-muted flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center transition-colors",
              dragging && "bg-muted border-foreground/30",
            )}
          >
            <UploadCloud className="text-muted-foreground size-5" />
            <span className="text-[14px] font-medium">
              Drop the CV here or choose a file
            </span>
            <span className="text-muted-foreground text-[12px]">
              PDF or Word, up to {CV_MAX_LABEL}
            </span>
          </label>
        )}
        <input
          ref={input}
          id="add-cv"
          type="file"
          accept={CV_ACCEPT}
          className="sr-only"
          onChange={(event) => pick(event.target.files?.[0] ?? null)}
        />
      </FormField>

      <FormEnd
        pending={pending}
        label={progress !== null ? `Uploading ${progress}%` : "Add applicant"}
        problem={problem || null}
        onCancel={onDone}
      />
    </form>
  );
}
