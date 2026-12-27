"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";

import { checkImport, importLeads } from "@/app/(admin)/sales/actions";
import { BackLink } from "@/components/admin/back-link";
import { Choose, FormField } from "@/components/admin/sales/controls";
import { CsvDrop, takeFile } from "@/components/admin/sales/csv-drop";
import {
  Figure,
  Problem,
  SalesHeading,
  STAGE_LOOK,
} from "@/components/admin/sales/parts";
import { ProfilePicker } from "@/components/admin/sales/profile-picker";
import { useRangePick } from "@/components/admin/sales/use-range-pick";
import { HoverLink } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { formatShortDay, formatTime } from "@/lib/booking/schedule";
import {
  CSV_FIELDS,
  guessFields,
  MAX_ROWS,
  parseCsv,
  readRows,
  type CsvField,
  type CsvTable,
  type ImportRow,
  type ReadRow,
} from "@/lib/sales/csv";
import { STAGE_LABEL } from "@/lib/sales/stages";
import type { ImportMatch, ImportRun, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const CHECK_SIZE = 1000;
const SEND_SIZE = 500;
const STEPS = ["Upload", "Match columns", "Check"];

type Good = Extract<ReadRow, { ok: true }>;
type Bad = Extract<ReadRow, { ok: false }>;
type Result = { added: number; updated: number; skipped: number };
type Opened = {
  name: string;
  table: CsvTable;
  used: number[];
  rest: number[];
};

async function readText(file: File) {
  const bytes = await file.arrayBuffer();
  const text = new TextDecoder("utf-8").decode(bytes);
  return text.includes("�")
    ? new TextDecoder("windows-1252").decode(bytes)
    : text;
}

const number = (value: number) => value.toLocaleString("en-US");

export function ImportScreen({
  options,
  runs,
  viewerId,
  everyone,
  campaignId = "",
}: {
  options: SalesOptions;
  runs: ImportRun[];
  viewerId: string;
  // Only a Super Admin can import leads for someone else.
  everyone: boolean;
  campaignId?: string;
}) {
  const [file, setFile] = useState<Opened | null>(null);
  const [fields, setFields] = useState<CsvField[]>([]);
  const [known, setKnown] = useState<Map<string, ImportMatch> | null>(null);
  const [update, setUpdate] = useState<ReadonlySet<string>>(new Set());
  const [defaults, setDefaults] = useState({
    profileId: "",
    campaignId,
    ownerId: viewerId,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const batch = useRef("");
  const { timezone } = options.settings;

  const step = known ? 2 : file ? 1 : 0;
  const rows = useMemo(
    () => (file ? readRows(file.table, fields) : []),
    [file, fields],
  );
  const good = rows.filter((row): row is Good => row.ok);
  const bad = rows.filter((row): row is Bad => !row.ok);
  const fresh = known
    ? good.filter(({ row }) => !known.has(row.linkedinUrl))
    : [];
  const seen = new Set<string>();
  const dupes = known
    ? good.filter(({ row }) => {
        const url = row.linkedinUrl;
        if (!known.has(url) || seen.has(url)) return false;
        seen.add(url);
        return true;
      })
    : [];
  const updating = dupes.filter(({ row }) => update.has(row.linkedinUrl));
  const left = dupes.length - updating.length;
  const sending = fresh.length + updating.length;
  const ranges = useRangePick(
    dupes.map(({ row }) => row.linkedinUrl),
    update,
    setUpdate,
  );

  const reset = () => {
    setFile(null);
    setKnown(null);
    setResult(null);
    setSent(null);
    setProblem(null);
  };

  async function open(picked: File) {
    setProblem(null);
    if (/\.(xlsx?|numbers)$/i.test(picked.name))
      return setProblem(
        "This is an Excel file. Save it as CSV first, then drop the CSV here.",
      );
    if (picked.size > 12 * 1024 * 1024)
      return setProblem("The file can be up to 12 MB.");
    const table = parseCsv(await readText(picked));
    if (!table.rows.length)
      return setProblem("No rows were found in this file.");
    if (table.rows.length > MAX_ROWS)
      return setProblem(
        `This file has ${number(table.rows.length)} rows. Split it into files of up to ${number(MAX_ROWS)}.`,
      );
    batch.current = crypto.randomUUID();
    const guessed = guessFields(table.headers, table.rows.slice(0, 200));
    const columns = guessed.map((_, index) => index);
    setFields(guessed);
    setFile({
      name: picked.name,
      table,
      used: columns.filter((index) => guessed[index] !== "skip"),
      rest: columns.filter((index) => guessed[index] === "skip"),
    });
  }

  useEffect(() => {
    const waiting = takeFile();
    if (waiting) queueMicrotask(() => void open(waiting));
  }, []);

  async function check() {
    setProblem(null);
    setBusy(true);
    try {
      const found = new Map<string, ImportMatch>();
      for (let at = 0; at < good.length; at += CHECK_SIZE) {
        const links = good
          .slice(at, at + CHECK_SIZE)
          .map(({ row }) => ({ url: row.linkedinUrl, id: row.linkedinId }));
        for (const match of await checkImport(links))
          found.set(match.url, match);
      }
      setKnown(found);
      setUpdate(new Set(found.keys()));
    } catch {
      setProblem("The check did not finish. Try again.");
    }
    setBusy(false);
  }

  async function run() {
    if (!file) return;
    setProblem(null);
    setBusy(true);
    const total: Result = { added: 0, updated: 0, skipped: 0 };
    const people: ImportRow[] = [
      ...fresh.map(({ row }) => row),
      ...updating.map(({ row }) => ({ ...row, update: true })),
    ];
    try {
      for (let at = 0; at < people.length; at += SEND_SIZE) {
        setSent(at);
        const answer = await importLeads({
          batch: batch.current,
          fileName: file.name,
          defaults,
          rows: people.slice(at, at + SEND_SIZE),
        });
        if (!answer.ok) throw new Error(answer.message);
        total.added += answer.data.added;
        total.updated += answer.data.updated;
        total.skipped += answer.data.skipped;
      }
      setResult(total);
    } catch (error) {
      setProblem(
        `${total.added + total.updated ? `${number(total.added + total.updated)} leads were saved before this stopped. ` : ""}${error instanceof Error && error.message ? error.message : "The import did not finish."} Press Import again, leads already added are skipped.`,
      );
    }
    setSent(null);
    setBusy(false);
  }

  const campaign = options.campaigns.find(
    (item) => item.id === defaults.campaignId,
  );
  const here = result ? STEPS.length : step;
  const back = (index: number) => {
    if (busy || result || index >= step) return;
    if (index === 0) reset();
    else setKnown(null);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <BackLink
        className="mb-3"
        href={
          campaignId ? `/sales/campaigns/${campaignId}` : "/sales/campaigns"
        }
      >
        {options.campaigns.find((item) => item.id === campaignId)?.name ||
          "Campaigns"}
      </BackLink>
      <SalesHeading
        title="Import leads"
        below={
          file
            ? `${file.name}, ${number(file.table.rows.length)} ${file.table.rows.length === 1 ? "row" : "rows"}`
            : null
        }
      >
        <Steps here={here} onBack={back} locked={busy || result !== null} />
      </SalesHeading>

      {result ? (
        <Done
          result={result}
          left={left + result.skipped}
          bad={bad.length}
          campaign={campaign ?? null}
          onAgain={reset}
        />
      ) : step === 0 ? (
        <>
          <CsvDrop
            className="min-h-72"
            onFile={(picked) => void open(picked)}
          />
          {problem ? <Problem className="mt-4">{problem}</Problem> : null}
          <PastImports runs={runs} timezone={timezone} />
        </>
      ) : step === 1 && file ? (
        <Match
          file={file}
          rows={rows}
          fields={fields}
          onField={(index, field) =>
            setFields((before) =>
              before.map((item, at) =>
                at === index
                  ? field
                  : field !== "skip" && field !== "background" && item === field
                    ? "skip"
                    : item,
              ),
            )
          }
        />
      ) : (
        <div className="space-y-5">
          <div className="bg-muted grid grid-cols-2 gap-x-6 gap-y-4 rounded-2xl p-5 sm:grid-cols-4">
            <Figure
              value={fresh.length}
              label="New leads"
              good={fresh.length > 0}
            />
            <Figure value={updating.length} label="To update" />
            <Figure value={left} label="Left as they are" />
            <Figure value={bad.length} label="With a problem" />
          </div>

          <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
            <FormField label="Which LinkedIn profile is this file from?">
              <ProfilePicker
                profiles={options.profiles}
                value={defaults.profileId}
                onChange={(profileId) =>
                  setDefaults((before) => ({ ...before, profileId }))
                }
              />
            </FormField>
            <FormField label="Campaign">
              <Choose
                label="Campaign"
                value={defaults.campaignId}
                onChange={(next) =>
                  setDefaults((before) => ({ ...before, campaignId: next }))
                }
                options={[
                  { value: "", label: "No campaign" },
                  ...options.campaigns
                    .filter(
                      (item) =>
                        !item.archived || item.id === defaults.campaignId,
                    )
                    .map((item) => ({
                      value: item.id,
                      label: item.name || "Untitled campaign",
                    })),
                ]}
              />
            </FormField>
            {everyone ? (
              <FormField label="Whose leads are these?">
                <Choose
                  label="Whose leads are these?"
                  value={defaults.ownerId}
                  onChange={(ownerId) =>
                    setDefaults((before) => ({ ...before, ownerId }))
                  }
                  options={[
                    { value: viewerId, label: "Mine" },
                    ...options.team
                      .filter((member) => member.id !== viewerId)
                      .map((member) => ({
                        value: member.id,
                        label: member.name,
                      })),
                  ]}
                />
              </FormField>
            ) : null}
          </div>

          {dupes.length ? (
            <section>
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 className="text-base font-medium">
                  Already in Sales{" "}
                  <span className="text-muted-foreground text-[13px] font-normal">
                    Tick to update them
                  </span>
                </h2>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    setUpdate(
                      updating.length === dupes.length
                        ? new Set()
                        : new Set(dupes.map(({ row }) => row.linkedinUrl)),
                    )
                  }
                >
                  {updating.length === dupes.length ? "Untick all" : "Tick all"}
                </Button>
              </div>
              <div
                onKeyDown={ranges.onKeyDown}
                className="border-border max-h-96 overflow-y-auto border-y"
              >
                <Table className="table-fixed">
                  <TableBody>
                    {dupes.map(({ row }, index) => {
                      const match = known?.get(row.linkedinUrl);
                      const on = update.has(row.linkedinUrl);
                      return (
                        <TableRow
                          key={row.linkedinUrl}
                          data-state={on ? "selected" : undefined}
                          {...ranges.row(index)}
                          className="hover:bg-muted data-[state=selected]:bg-gd-green/[0.07] cursor-pointer"
                        >
                          <TableCell className="w-10 pl-3">
                            <Checkbox
                              checked={on}
                              aria-label={`Update ${row.fullName}`}
                              {...ranges.box(index)}
                            />
                          </TableCell>
                          <TableCell className="py-2.5">
                            <span className="block truncate text-[15px] leading-5 font-medium">
                              {row.fullName || match?.fullName || "No name"}
                            </span>
                            <span className="text-muted-foreground block truncate text-xs">
                              {row.company || match?.company}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground w-[30%] truncate text-[13px] max-sm:hidden">
                            {match?.campaign || "No campaign"}
                          </TableCell>
                          <TableCell className="w-32 text-[13px] sm:w-[20%]">
                            {match?.stage ? (
                              <span
                                className={cn(
                                  "inline-block rounded-md px-2 py-0.5 leading-[18px]",
                                  STAGE_LOOK[match.stage],
                                )}
                              >
                                {STAGE_LABEL[match.stage]}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                {match?.contact}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </section>
          ) : null}

          {bad.length ? <BadRows rows={bad} /> : null}
        </div>
      )}

      {step > 0 && !result ? (
        <div className="bg-background/90 border-border sticky bottom-0 z-20 mt-6 border-t py-3 backdrop-blur-md">
          {problem ? <Problem className="mb-3">{problem}</Problem> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p
              aria-live="polite"
              className="text-muted-foreground mr-auto text-[13px] tabular-nums"
            >
              {sent !== null ? (
                `${number(sent)} of ${number(sending)} saved`
              ) : step === 1 ? (
                good.length ? (
                  `${number(good.length)} of ${number(rows.length)} rows are ready`
                ) : (
                  <span className="text-amber-900">
                    Match a name and the LinkedIn profile first
                  </span>
                )
              ) : null}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              disabled={busy}
              onClick={() => back(step - 1)}
            >
              Back
            </Button>
            <Button
              type="button"
              variant="admin-cta"
              size="lg"
              disabled={busy || (step === 1 ? !good.length : !sending)}
              onClick={() => void (step === 1 ? check() : run())}
            >
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {step === 1
                ? "Check for duplicates"
                : importLabel(fresh.length, updating.length)}
            </Button>
          </div>
          {sent !== null ? (
            <Progress
              value={Math.round((sent / Math.max(1, sending)) * 100)}
              aria-label="Import progress"
              className="mt-3"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Steps({
  here,
  locked,
  onBack,
}: {
  here: number;
  locked: boolean;
  onBack: (index: number) => void;
}) {
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[13px]">
      {STEPS.map((label, index) => {
        const done = index < here;
        const now = index === here;
        return (
          <li key={label} aria-current={now ? "step" : undefined}>
            <Button
              type="button"
              variant="ghost"
              disabled={!done || locked}
              onClick={() => onBack(index)}
              className={cn(
                "gap-2 px-2 text-[13px] disabled:opacity-100",
                now ? "text-foreground" : "text-muted-foreground font-normal",
              )}
            >
              <span
                className={cn(
                  "grid size-5 place-items-center rounded-full text-xs tabular-nums",
                  done
                    ? "text-gd-green-ink bg-good-soft"
                    : now
                      ? "bg-foreground text-background"
                      : "bg-secondary",
                )}
              >
                {done ? <Check className="size-3" /> : index + 1}
              </span>
              {label}
            </Button>
          </li>
        );
      })}
    </ol>
  );
}

function Done({
  result,
  left,
  bad,
  campaign,
  onAgain,
}: {
  result: Result;
  left: number;
  bad: number;
  campaign: { id: string; name: string } | null;
  onAgain: () => void;
}) {
  const leads = (count: number) =>
    `${number(count)} ${count === 1 ? "lead" : "leads"}`;
  const more = [
    result.added && result.updated ? `${leads(result.updated)} updated` : "",
    left ? `${leads(left)} left as ${left === 1 ? "it was" : "they were"}` : "",
    bad ? `${number(bad)} ${bad === 1 ? "row" : "rows"} skipped` : "",
  ].filter(Boolean);
  return (
    <section className="animate-in fade-in-0 slide-in-from-bottom-2 bg-good-soft rounded-2xl p-6 duration-300 sm:p-8">
      <h2 className="text-gd-green-ink text-2xl leading-8 font-semibold tracking-[-0.02em]">
        {result.added || !result.updated
          ? `${leads(result.added)} added`
          : `${leads(result.updated)} updated`}
      </h2>
      {more.length ? (
        <p className="text-gd-green-ink/80 mt-1 text-[15px] leading-6">
          {more.join(", ")}
        </p>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild variant="admin-cta" size="lg">
          <HoverLink
            href={
              campaign ? `/sales/campaigns/${campaign.id}` : "/sales/campaigns"
            }
          >
            {campaign
              ? `Open ${campaign.name || "the campaign"}`
              : "See the campaigns"}
          </HoverLink>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={onAgain}
          className="border-transparent bg-white shadow-xs hover:bg-white hover:shadow-md"
        >
          Import another file
        </Button>
      </div>
    </section>
  );
}

function PastImports({
  runs,
  timezone,
}: {
  runs: ImportRun[];
  timezone: string;
}) {
  if (!runs.length) return null;
  return (
    <section className="mt-8">
      <h2 className="text-base font-medium">Past imports</h2>
      <ul className="divide-border mt-1 divide-y">
        {runs.map((item) => (
          <li
            key={item.id}
            className="text-muted-foreground grid grid-cols-2 gap-x-6 gap-y-0.5 py-3 text-[13px] leading-5 tabular-nums md:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]"
          >
            <span className="text-foreground col-span-2 truncate text-sm font-medium md:col-span-1">
              {item.fileName}
            </span>
            <span>{number(item.added)} added</span>
            <span>{number(item.skipped)} skipped</span>
            <span className="truncate">{item.by}</span>
            <span className="md:text-right">
              {formatShortDay(item.createdAt, timezone)},{" "}
              {formatTime(item.createdAt, timezone)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BadRows({ rows }: { rows: Bad[] }) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="group -ml-2.5">
          <ChevronRight
            data-icon="inline-start"
            className="transition-transform duration-150 group-data-[state=open]:rotate-90"
          />
          {rows.length === 1
            ? "1 row with a problem"
            : `${number(rows.length)} rows with a problem`}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="divide-border max-h-60 divide-y overflow-y-auto text-[13px]">
          {rows.slice(0, 200).map((row) => (
            <li key={row.line} className="flex justify-between gap-3 py-2">
              <span className="truncate">
                Row {row.line}
                {row.name ? `, ${row.name}` : ""}
              </span>
              <span className="shrink-0 text-amber-900">{row.problem}</span>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function importLabel(adding: number, updating: number) {
  const leads = (count: number) =>
    `${number(count)} ${count === 1 ? "lead" : "leads"}`;
  if (adding && updating)
    return `Add ${number(adding)}, update ${number(updating)}`;
  if (updating) return `Update ${leads(updating)}`;
  return `Import ${leads(adding)}`;
}

function Match({
  file,
  rows,
  fields,
  onField,
}: {
  file: Opened;
  rows: ReadRow[];
  fields: CsvField[];
  onField: (index: number, field: CsvField) => void;
}) {
  const { headers, rows: cells } = file.table;
  const column = (index: number) => (
    <Column
      key={index}
      header={headers[index]}
      example={cells.find((row) => row[index])?.[index] ?? ""}
      field={fields[index]}
      onField={(field) => onField(index, field)}
    />
  );
  return (
    <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="max-lg:order-last">
        {file.used.length ? (
          <ul className="divide-border divide-y">{file.used.map(column)}</ul>
        ) : null}
        {file.rest.length ? (
          <Collapsible defaultOpen={!file.used.length} className="mt-2">
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="group text-muted-foreground -ml-2.5"
              >
                <ChevronRight
                  data-icon="inline-start"
                  className="transition-transform duration-150 group-data-[state=open]:rotate-90"
                />
                {file.rest.length === 1
                  ? "1 more column, not imported"
                  : `${number(file.rest.length)} more columns, not imported`}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="divide-border divide-y">
                {file.rest.map(column)}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        ) : null}
      </div>
      <Preview rows={rows} />
    </div>
  );
}

function Column({
  header,
  example,
  field,
  onField,
}: {
  header: string;
  example: string;
  field: CsvField;
  onField: (field: CsvField) => void;
}) {
  const off = field === "skip";
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_11.5rem] items-center gap-x-6 py-2.5 sm:grid-cols-[minmax(0,1fr)_14rem]">
      <div className={cn("min-w-0", off && "opacity-60")}>
        <p className="truncate text-sm leading-5 font-medium">{header}</p>
        <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
          {example || "Empty"}
        </p>
      </div>
      <Choose
        label={`${header} goes to`}
        value={field}
        onChange={(value) => onField(value as CsvField)}
        className={off ? "text-muted-foreground" : undefined}
        options={Object.entries(CSV_FIELDS).map(([value, label]) => ({
          value,
          label,
        }))}
      />
    </li>
  );
}

function Preview({ rows }: { rows: ReadRow[] }) {
  const [at, setAt] = useState(0);
  const item = rows[Math.min(at, rows.length - 1)];
  if (!item) return null;
  const lead = item.ok ? item.row : null;
  const facts: [string, string][] = lead
    ? [
        [
          "LinkedIn",
          lead.linkedinUrl.replace(/^https:\/\/www\.linkedin\.com\//, ""),
        ],
        ["Email", lead.email],
        ["Phone", lead.phone],
        ["Location", lead.location],
        ["Co. LinkedIn", lead.companyLinkedinUrl],
        ["Website", lead.companyWebsite],
        ["Background", lead.background],
      ]
    : [];
  return (
    <aside
      aria-label="Preview"
      className="bg-muted min-w-0 rounded-2xl p-5 lg:sticky lg:top-[calc(4.5rem+var(--notice))]"
    >
      <div className="text-muted-foreground -mt-1.5 -mr-2 mb-2 flex items-center justify-between text-[13px] tabular-nums">
        <span>
          Lead {number(Math.min(at, rows.length - 1) + 1)} of{" "}
          {number(rows.length)}
        </span>
        <span className="flex">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Lead before"
            disabled={at === 0}
            onClick={() => setAt(at - 1)}
            className="hover:bg-white"
          >
            <ChevronLeft />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Lead after"
            disabled={at >= rows.length - 1}
            onClick={() => setAt(at + 1)}
            className="hover:bg-white"
          >
            <ChevronRight />
          </Button>
        </span>
      </div>
      <p className="truncate text-lg leading-6 font-medium tracking-[-0.015em]">
        {(lead ? lead.fullName : item.ok ? "" : item.name) || "No name"}
      </p>
      {lead ? (
        <>
          <p className="text-muted-foreground min-h-5 truncate text-sm leading-5">
            {[lead.jobTitle, lead.company].filter(Boolean).join(", ")}
          </p>
          <dl className="mt-3 space-y-1 text-[13px] leading-5">
            {facts.map(([label, value]) =>
              value ? (
                <div
                  key={label}
                  className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3"
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="line-clamp-3 break-words">{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </>
      ) : item.ok ? null : (
        <p className="mt-1 text-sm text-amber-900">{item.problem}</p>
      )}
    </aside>
  );
}
