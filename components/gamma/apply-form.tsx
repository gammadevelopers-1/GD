"use client";

import { track } from "@vercel/analytics";
import Link from "next/link";
import { Check, ChevronDown, FileText, UploadCloud, X } from "lucide-react";
import { useRef, useState, type DragEvent, type FormEvent } from "react";

import { putFile } from "@/lib/chat/upload";
import { careers } from "@/lib/content/careers";
import {
  CITIES,
  ANSWER_NEEDED,
  answerField,
  CV_ACCEPT,
  checkCity,
  checkCvFile,
  fileSize,
  missingAnswer,
  parseAnswers,
  parseApplication,
  type ApplyField,
  type ApplyQuestion,
} from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";

const { form } = careers;

// Dark fields, with Chrome's autofill kept dark too.
const FIELD =
  "h-11 [@media(max-height:760px)]:h-10 w-full rounded-[10px] border bg-white/[0.035] px-3.5 text-[14.5px] text-dark-head outline-none transition-colors duration-200 ease-out placeholder:text-dim-dark/70 hover:border-dark-line-strong focus:border-brand/60 focus:bg-white/[0.05] autofill:shadow-[inset_0_0_0_1000px_#202328] autofill:[-webkit-text-fill-color:#ecece4]";

const LABEL = "text-dark-body mb-1.5 block text-[12.5px] font-medium";

const BAD = "border-[#fb923c] shadow-[0_0_0_3px_rgba(251,146,60,0.14)]";

function Required() {
  return (
    <span aria-hidden className="text-brand ml-0.5">
      *
    </span>
  );
}

export function ApplyForm({
  campaignId,
  questions,
}: {
  campaignId: string;
  // What this campaign asks, next to the usual fields.
  questions: ApplyQuestion[];
}) {
  const [sending, setSending] = useState(false);
  // How much of the CV has gone up, 0 to 100, while it uploads.
  const [progress, setProgress] = useState<number | null>(null);
  // The CV already in storage, so a retry after a typo does not upload again.
  const uploaded = useRef<{ file: File; path: string } | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [badField, setBadField] = useState<ApplyField | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [city, setCity] = useState("");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Said as soon as they pick, before they fill in the rest and upload a CV.
  function pickCity(next: string) {
    setCity(next);
    const problem = checkCity(next);
    if (problem) {
      setError(problem);
      setBadField("city");
    } else if (badField === "city") {
      setError("");
      setBadField(null);
    }
  }

  function pick(next: File | null) {
    setFile(next);
    if (!next) return;
    const problem = checkCvFile(next);
    if (problem) {
      setError(problem);
      setBadField("cv");
    } else if (badField === "cv") {
      setError("");
      setBadField(null);
    }
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) pick(dropped);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;

    const formEl = event.currentTarget;
    const data = new FormData(formEl);
    const parsed = parseApplication(Object.fromEntries(data.entries()));
    if (!parsed.ok) {
      setError(parsed.error);
      setBadField(parsed.field);
      return;
    }
    const answers = parseAnswers(
      questions.map(({ id }) => ({ id, answer: data.get(answerField(id)) })),
    );
    const missing = missingAnswer(questions, answers);
    if (missing) {
      setError(ANSWER_NEEDED);
      setBadField(answerField(missing.id));
      document.getElementById(answerField(missing.id))?.focus();
      return;
    }
    const fileProblem = file ? checkCvFile(file) : "Attach your CV.";
    if (fileProblem || !file) {
      setError(fileProblem ?? "Attach your CV.");
      setBadField("cv");
      return;
    }

    setSending(true);
    setError("");
    setBadField(null);
    try {
      // Step one: the CV goes straight to storage (up to 30 MB), with a link
      // from the server. Step two: the details, naming the uploaded file.
      let path = uploaded.current?.file === file ? uploaded.current.path : null;
      if (!path) {
        const start = await fetch("/api/careers/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ campaign: campaignId, size: file.size }),
        });
        const link = (await start.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          path?: string;
          url?: string;
        } | null;
        if (!start.ok || !link?.ok || !link.path || !link.url) {
          setError(link?.error || form.error);
          setBadField("cv");
          return;
        }
        setProgress(0);
        await putFile(link.url, file, (sent) =>
          setProgress(Math.min(99, Math.round((sent / file.size) * 100))),
        );
        path = link.path;
        uploaded.current = { file, path };
      }
      setProgress(null);

      const response = await fetch("/api/careers/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...parsed.value,
          answers,
          campaign: campaignId,
          upload: path,
          fileName: file.name,
        }),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        field?: ApplyField;
      } | null;
      if (!response.ok || !result?.ok) {
        // A refused file is gone from storage, so the next try uploads again.
        if (result?.field === "cv") uploaded.current = null;
        setError(result?.error || form.error);
        setBadField(result?.field ?? null);
        return;
      }
      uploaded.current = null;
      formEl.reset();
      setFile(null);
      setCity("");
      setDone(true);
      track("Application sent");
    } catch (problem) {
      setError(
        problem instanceof Error && /upload|internet/i.test(problem.message)
          ? "Your CV did not finish uploading. Check your internet and send again."
          : form.error,
      );
    } finally {
      setSending(false);
      setProgress(null);
    }
  }

  if (done) {
    return (
      <div className="py-6 text-center">
        <span
          aria-hidden
          className="bg-brand/12 text-brand mx-auto grid size-12 place-items-center rounded-full"
        >
          <Check className="size-6" strokeWidth={2.2} />
        </span>
        <h3 className="font-display text-dark-head mt-5 text-[26px] leading-[1.1] font-bold tracking-[-0.035em]">
          {form.success.title}
        </h3>
        <p className="text-dark-body mx-auto mt-3 max-w-[36ch] text-[14.5px] leading-[1.6]">
          {form.success.body}
        </p>
        <Link
          href="/careers"
          className="text-dark-head hover:text-brand mt-6 inline-block text-[14px] font-semibold underline underline-offset-4 transition-colors duration-200"
        >
          {form.success.back}
        </Link>
      </div>
    );
  }

  const ring = (field: ApplyField) =>
    cn(FIELD, badField === field ? BAD : "border-dark-line");

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="relative grid gap-3 sm:gap-3.5 [@media(max-height:760px)]:gap-3"
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] sm:gap-3.5">
        <div>
          <label className={LABEL} htmlFor="fullName">
            {form.labels.fullName}
            <Required />
          </label>
          <input
            id="fullName"
            name="fullName"
            autoComplete="name"
            maxLength={120}
            placeholder={form.placeholders.fullName}
            className={ring("fullName")}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="city">
            {form.labels.city}
            <Required />
          </label>
          <div className="relative">
            <select
              id="city"
              name="city"
              value={city}
              onChange={(event) => pickCity(event.target.value)}
              autoComplete="address-level2"
              className={cn(
                ring("city"),
                "cursor-pointer appearance-none pr-9 [color-scheme:dark] [&>option]:bg-[#202328] [&>option]:text-[#ecece4]",
                !city && "text-dim-dark/70",
              )}
            >
              <option value="" disabled hidden>
                {form.placeholders.city}
              </option>
              {CITIES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden
              className="text-dim-dark pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
        <div>
          <label className={LABEL} htmlFor="email">
            {form.labels.email}
            <Required />
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            placeholder={form.placeholders.email}
            className={ring("email")}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="phone">
            {form.labels.phone}
            <Required />
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={40}
            placeholder={form.placeholders.phone}
            className={ring("phone")}
          />
        </div>
      </div>

      <div>
        <label className={LABEL} htmlFor="link">
          {form.labels.link}
          <span className="text-dim-dark ml-1.5 font-normal">
            {form.optional}
          </span>
        </label>
        <input
          id="link"
          name="link"
          type="url"
          inputMode="url"
          autoComplete="url"
          maxLength={300}
          placeholder={form.placeholders.link}
          className={ring("link")}
        />
      </div>

      {questions.map(({ id, text, required }) => (
        <div key={id}>
          <label className={LABEL} htmlFor={answerField(id)}>
            {text}
            {required ? (
              <Required />
            ) : (
              <span className="text-dim-dark ml-1.5 font-normal">
                {form.optional}
              </span>
            )}
          </label>
          <textarea
            id={answerField(id)}
            name={answerField(id)}
            aria-required={required}
            maxLength={3000}
            className={cn(
              ring(answerField(id)),
              "field-sizing-content h-auto max-h-60 min-h-[70px] resize-none py-2.5 leading-[1.5]",
            )}
          />
        </div>
      ))}

      <div>
        <span className={LABEL} id="cv-label">
          {form.labels.cv}
          <Required />
        </span>
        {file ? (
          <div
            className={cn(
              "flex items-center justify-between gap-3 rounded-[10px] border bg-white/[0.035] px-3 py-2.5",
              badField === "cv" ? BAD : "border-dark-line",
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="bg-brand/10 text-brand grid size-9 shrink-0 place-items-center rounded-[8px]">
                <FileText
                  aria-hidden
                  className="size-[18px]"
                  strokeWidth={1.7}
                />
              </span>
              <div className="min-w-0">
                <p className="text-dark-head truncate text-[14px] font-medium">
                  {file.name}
                </p>
                <p className="text-dim-dark text-[12px]">
                  {fileSize(file.size)}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="text-dark-body hover:text-brand rounded-md px-2 py-1.5 text-[13px] font-semibold transition-colors duration-200"
              >
                {form.change}
              </button>
              <button
                type="button"
                onClick={() => pick(null)}
                aria-label={form.remove}
                className="text-dim-dark hover:text-dark-head grid size-8 place-items-center rounded-md transition-colors duration-200"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
          </div>
        ) : (
          <label
            htmlFor="cv"
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-[10px] border border-dashed px-3 py-3 transition-colors duration-200",
              badField === "cv"
                ? BAD
                : dragging
                  ? "border-brand/60 bg-brand/[0.06]"
                  : "border-dark-line-strong hover:border-brand/45 hover:bg-white/[0.03]",
            )}
          >
            <span className="bg-brand/10 text-brand grid size-9 shrink-0 place-items-center rounded-[8px]">
              <UploadCloud
                aria-hidden
                className="size-[18px]"
                strokeWidth={1.7}
              />
            </span>
            <span className="min-w-0">
              <span className="text-dark-head block text-[14px] font-medium">
                {form.drop}
              </span>
              <span className="text-dim-dark block text-[12px]">
                {form.dropNote}
              </span>
            </span>
          </label>
        )}
        <input
          ref={input}
          id="cv"
          type="file"
          accept={CV_ACCEPT}
          aria-labelledby="cv-label"
          className="sr-only"
          onChange={(event) => {
            pick(event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
        />
      </div>

      <div className="mt-1.5">
        <button
          type="submit"
          disabled={sending}
          className="bg-brand text-ink hover:bg-brand-hover inline-flex h-12 w-full items-center justify-center rounded-[12px] px-6 text-[15px] font-semibold transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-current disabled:pointer-events-none disabled:opacity-60 [@media(max-height:760px)]:h-11"
        >
          {progress !== null
            ? `Uploading your CV ${progress}%`
            : sending
              ? form.sending
              : form.submit}
        </button>
        <p aria-live="polite" className="mt-2.5 text-center">
          {error ? (
            <span className="text-[13px] font-medium text-[#fdba74]">
              {error}
            </span>
          ) : (
            <span className="text-dim-dark text-[12px]">
              {form.privacyNote}
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
