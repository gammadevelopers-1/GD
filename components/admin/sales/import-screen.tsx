"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ArrowRight, Check, FileUp, Loader2, Upload } from "lucide-react";

import { checkImport, importLeads } from "@/app/(admin)/sales/actions";
import {
  Crumbs,
  Nothing,
  Panel,
  Problem,
  SalesHeading,
  StagePill,
} from "@/components/admin/sales/parts";
import { ProfilePicker } from "@/components/admin/sales/profile-picker";
import { useRangePick } from "@/components/admin/sales/use-range-pick";
import { FormSelect } from "@/components/common/form-select";
import { Field } from "@/components/super-admin/parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import type { ImportMatch, ImportRun, SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const CHECK_SIZE = 1000;
const SEND_SIZE = 500;
const STEPS = ["Upload", "Match columns", "Check and import"];

type Good = Extract<ReadRow, { ok: true }>;
type Bad = Extract<ReadRow, { ok: false }>;
type Result = { added: number; updated: number; skipped: number };

const CHECK =
  "data-[state=checked]:border-gd-green-edge data-[state=checked]:bg-gd-green-edge border-black/25 bg-white data-[state=checked]:text-white!";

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
  campaignId = "",
}: {
  options: SalesOptions;
  runs: ImportRun[];
  viewerId: string;
  campaignId?: string;
}) {
  const [file, setFile] = useState<{ name: string; table: CsvTable } | null>(
    null,
  );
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
    setFields(guessFields(table.headers, table.rows.slice(0, 200)));
    setFile({ name: picked.name, table });
  }

  async function check() {
    setProblem(null);
    setBusy(true);
    try {
      const found = new Map<string, ImportMatch>();
      for (let at = 0; at < good.length; at += CHECK_SIZE) {
        const links = good
          .slice(at, at + CHECK_SIZE)
          .map(({ row }) => row.linkedinUrl);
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

  return (
    <div className="mx-auto max-w-[1080px]">
      <Crumbs
        items={[
          { label: "Campaigns", href: "/sales/campaigns" },
          { label: "Import" },
        ]}
      />
      <SalesHeading title="Import leads" />

      <ol className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px]">
        {STEPS.map((label, index) => {
          const done = index < step || result !== null;
          const here = index === step && !result;
          return (
            <li
              key={label}
              aria-current={here ? "step" : undefined}
              className={cn(
                "flex items-center gap-2",
                here ? "font-semibold text-black" : "text-black/55",
              )}
            >
              <span
                className={cn(
                  "grid size-5 place-items-center rounded-full text-[11px] tabular-nums",
                  done
                    ? "bg-gd-green-edge text-white"
                    : here
                      ? "bg-gd-panel-dark text-white"
                      : "bg-black/[0.07] text-black/60",
                )}
              >
                {done ? <Check className="size-3" /> : index + 1}
              </span>
              {label}
            </li>
          );
        })}
      </ol>

      {result ? (
        <Panel title="Import finished">
          <p className="text-[13px] leading-6 text-black/70">
            {number(result.added)} {result.added === 1 ? "lead" : "leads"}{" "}
            added.
            {result.updated ? ` ${number(result.updated)} updated.` : ""}
            {left + result.skipped
              ? ` ${number(left + result.skipped)} already in Sales, left as they were.`
              : ""}
            {bad.length ? ` ${number(bad.length)} rows skipped.` : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              asChild
              variant="admin-cta"
              size="admin-lg"
              data-button-fill
            >
              <Link
                href={
                  defaults.campaignId
                    ? `/sales/campaigns/${defaults.campaignId}`
                    : "/sales/campaigns"
                }
              >
                <span className="button-fill-fx__label">
                  {defaults.campaignId
                    ? "Open the campaign"
                    : "See the campaigns"}
                </span>
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button
              type="button"
              variant="admin-secondary"
              size="admin-lg"
              onClick={reset}
              className="text-[13px]! font-medium!"
            >
              Import another file
            </Button>
          </div>
        </Panel>
      ) : step === 0 ? (
        <Drop onFile={(picked) => void open(picked)} />
      ) : step === 1 && file ? (
        <Match
          file={file}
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
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title={file?.name}>
            <dl className="divide-y divide-black/[0.06]">
              {(
                [
                  ["New leads to add", fresh.length, "text-gd-green-deep"],
                  ["Already in Sales, will be updated", updating.length, ""],
                  ["Already in Sales, left as they are", left, ""],
                  ["Rows with a problem, skipped", bad.length, ""],
                ] as const
              ).map(([label, value, ink]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                >
                  <dt className="text-black/65">{label}</dt>
                  <dd className={cn("font-semibold tabular-nums", ink)}>
                    {number(value)}
                  </dd>
                </div>
              ))}
            </dl>
            {bad.length ? (
              <ScrollArea
                className="mt-3 rounded-xl border border-black/[0.07] bg-white"
                viewportClassName="max-h-52"
              >
                <ul className="divide-y divide-black/[0.05] px-3 text-[12px]">
                  {bad.slice(0, 200).map((row) => (
                    <li
                      key={row.line}
                      className="flex justify-between gap-3 py-1.5"
                    >
                      <span className="truncate text-black/65">
                        Row {row.line}
                        {row.name ? `, ${row.name}` : ""}
                      </span>
                      <span className="shrink-0 text-amber-900">
                        {row.problem}
                      </span>
                    </li>
                  ))}
                </ul>
              </ScrollArea>
            ) : null}
          </Panel>
          <Panel title="For every lead in this file">
            <div className="space-y-4">
              <Field label="Which LinkedIn profile is this file from?">
                <ProfilePicker
                  profiles={options.profiles}
                  value={defaults.profileId}
                  onChange={(profileId) =>
                    setDefaults((before) => ({ ...before, profileId }))
                  }
                />
              </Field>
              <Field label="Campaign">
                <FormSelect
                  ariaLabel="Campaign"
                  value={defaults.campaignId}
                  onValueChange={(campaignId) =>
                    setDefaults((before) => ({ ...before, campaignId }))
                  }
                  triggerClassName="h-10! w-full rounded-xl bg-white"
                  options={[
                    { value: "", label: "No campaign" },
                    ...options.campaigns
                      .filter(
                        (item) =>
                          !item.archived || item.id === defaults.campaignId,
                      )
                      .map((item) => ({ value: item.id, label: item.name })),
                  ]}
                />
              </Field>
              <Field label="Owner">
                <FormSelect
                  ariaLabel="Owner"
                  value={defaults.ownerId}
                  onValueChange={(ownerId) =>
                    setDefaults((before) => ({ ...before, ownerId }))
                  }
                  triggerClassName="h-10! w-full rounded-xl bg-white"
                  options={options.team.map((member) => ({
                    value: member.id,
                    label: member.name,
                  }))}
                />
              </Field>
            </div>
          </Panel>
          {dupes.length ? (
            <Panel
              className="lg:col-span-2"
              title={`Already in Sales (${number(dupes.length)})`}
              action={
                <Button
                  type="button"
                  variant="admin-ghost"
                  size="admin-sm"
                  onClick={() =>
                    setUpdate(
                      updating.length === dupes.length
                        ? new Set()
                        : new Set(dupes.map(({ row }) => row.linkedinUrl)),
                    )
                  }
                  className="text-xs! font-medium!"
                >
                  {updating.length === dupes.length ? "Untick all" : "Tick all"}
                </Button>
              }
            >
              <p className="mb-3 text-[12.5px] leading-5 text-black/60">
                Ticked people get the details from this file and move to the
                campaign picked above. Their stage, notes and calls stay. Shift
                + click or Shift + arrow keys ticks many at once.
              </p>
              <ScrollArea
                className="rounded-xl border border-black/[0.07] bg-white"
                viewportClassName="max-h-96"
                onKeyDown={ranges.onKeyDown}
              >
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow className="border-black/[0.07] hover:bg-transparent">
                      <TableHead className="w-11 pl-3">
                        <Checkbox
                          checked={
                            updating.length === dupes.length
                              ? true
                              : updating.length
                                ? "indeterminate"
                                : false
                          }
                          aria-label="Update all"
                          onCheckedChange={() =>
                            setUpdate(
                              updating.length === dupes.length
                                ? new Set()
                                : new Set(
                                    dupes.map(({ row }) => row.linkedinUrl),
                                  ),
                            )
                          }
                          className={CHECK}
                        />
                      </TableHead>
                      {["Name", "Now in campaign", "Stage"].map((head) => (
                        <TableHead
                          key={head}
                          className="text-[12px] font-medium text-black/55"
                        >
                          {head}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dupes.map(({ row }, index) => {
                      const match = known?.get(row.linkedinUrl);
                      const on = update.has(row.linkedinUrl);
                      return (
                        <TableRow
                          key={row.linkedinUrl}
                          data-state={on ? "selected" : undefined}
                          {...ranges.row(index)}
                          className="data-[state=selected]:bg-gd-green/[0.06] cursor-pointer border-black/[0.06] hover:bg-black/[0.02]"
                        >
                          <TableCell className="pl-3">
                            <Checkbox
                              checked={on}
                              aria-label={`Update ${row.fullName}`}
                              {...ranges.box(index)}
                              className={CHECK}
                            />
                          </TableCell>
                          <TableCell className="max-w-72 py-2">
                            <span className="block truncate font-semibold">
                              {row.fullName || match?.fullName || "No name"}
                            </span>
                            <span className="block truncate text-[12px] text-black/55">
                              {row.company || match?.company}
                            </span>
                          </TableCell>
                          <TableCell className="text-black/65">
                            {match?.campaign || "None"}
                          </TableCell>
                          <TableCell>
                            {match ? <StagePill value={match.stage} /> : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ScrollArea>
            </Panel>
          ) : null}
        </div>
      )}

      {sent !== null ? (
        <div className="mt-4">
          <Progress
            value={Math.round((sent / Math.max(1, sending)) * 100)}
            aria-label="Import progress"
          />
          <p className="mt-1.5 text-[12px] text-black/55 tabular-nums">
            {number(sent)} of {number(sending)}
          </p>
        </div>
      ) : null}
      {problem ? <Problem className="mt-4">{problem}</Problem> : null}

      {step > 0 && !result ? (
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {step === 1 && !good.length ? (
            <p className="mr-auto text-[12.5px] text-amber-900">
              Match a name column and the LinkedIn profile column first.
            </p>
          ) : null}
          <Button
            type="button"
            variant="admin-ghost"
            size="admin-lg"
            disabled={busy}
            onClick={() => (step === 2 ? setKnown(null) : reset())}
            className="text-[13px]! font-medium!"
          >
            Back
          </Button>
          <Button
            type="button"
            variant="admin-cta"
            size="admin-lg"
            data-button-fill
            disabled={busy || (step === 1 ? !good.length : !sending)}
            onClick={() => void (step === 1 ? check() : run())}
            className="text-[13px]! font-semibold!"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            <span className="button-fill-fx__label">
              {step === 1
                ? "Check for duplicates"
                : importLabel(fresh.length, updating.length)}
            </span>
          </Button>
        </div>
      ) : null}

      {step === 0 ? (
        <Panel title="Past imports" className="mt-4">
          {runs.length ? (
            <ul className="-my-1 divide-y divide-black/[0.06]">
              {runs.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-[13px]"
                >
                  <span className="min-w-0 truncate font-medium">
                    {item.fileName}
                  </span>
                  <span className="text-[12px] text-black/55 tabular-nums">
                    {number(item.added)} added, {number(item.skipped)} skipped
                    {item.by ? `, ${item.by}` : ""},{" "}
                    {formatShortDay(item.createdAt, timezone)}{" "}
                    {formatTime(item.createdAt, timezone)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Nothing>No imports yet.</Nothing>
          )}
        </Panel>
      ) : null}
    </div>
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

function Drop({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) onFile(picked);
        }}
      />
      <Button
        type="button"
        variant="admin-dashed"
        size="none"
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const picked = event.dataTransfer.files[0];
          if (picked) onFile(picked);
        }}
        className={cn(
          "min-h-44 flex-col gap-3 text-[13px]! font-semibold!",
          over && "border-brand/60 bg-brand/[0.06]",
        )}
      >
        {over ? (
          <FileUp className="size-5" />
        ) : (
          <Upload className="size-5 text-black/40" />
        )}
        Drop a CSV here or browse
      </Button>
    </>
  );
}

function Match({
  file,
  fields,
  onField,
}: {
  file: { name: string; table: CsvTable };
  fields: CsvField[];
  onField: (index: number, field: CsvField) => void;
}) {
  const { headers, rows } = file.table;
  return (
    <Panel
      title={file.name}
      action={
        <span className="text-[12px] text-black/55 tabular-nums">
          {number(rows.length)} rows
        </span>
      }
    >
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow className="border-black/[0.07] hover:bg-transparent">
            {["Column in the file", "Example", "Goes to"].map((head) => (
              <TableHead
                key={head}
                className="text-[12px] font-medium text-black/55"
              >
                {head}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {headers.map((header, index) => (
            <TableRow
              key={`${header}-${index}`}
              className="border-black/[0.06] hover:bg-transparent"
            >
              <TableCell className="max-w-40 truncate font-medium">
                {header}
              </TableCell>
              <TableCell className="max-w-64 truncate text-black/60">
                {rows.find((row) => row[index])?.[index] ?? ""}
              </TableCell>
              <TableCell className="w-52">
                <FormSelect
                  ariaLabel={`${header} goes to`}
                  value={fields[index]}
                  onValueChange={(value) => onField(index, value as CsvField)}
                  triggerClassName={cn(
                    "h-9! w-44 rounded-xl bg-white text-[13px]",
                    fields[index] === "skip" && "text-black/50",
                  )}
                  options={Object.entries(CSV_FIELDS).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}
