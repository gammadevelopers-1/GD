"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2, Wallet } from "lucide-react";

import {
  deleteMoney,
  receiveMoney,
  saveMoney,
  type MoneyInput,
} from "@/app/(admin)/finances/actions";
import { WriteOnly } from "@/components/admin/can-change";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmDialog,
  DatePicker,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PANEL } from "@/lib/admin-ui";
import {
  MONEY_KINDS,
  MONEY_LABEL,
  rupees,
  type MoneyEntry,
  type MoneyKind,
  type MoneyTotals,
} from "@/lib/company/money";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import { dayLabel } from "@/lib/work/tasks";

export function MoneyScreen({
  totals,
  entries,
  pending,
  today,
  monthNav,
}: {
  totals: MoneyTotals;
  entries: MoneyEntry[];
  pending: MoneyEntry[];
  today: string;
  monthNav: React.ReactNode;
}) {
  const [editing, setEditing] = useState<MoneyEntry | "new" | null>(null);
  const words = useQuery().trim().toLowerCase();
  const match = (entry: MoneyEntry) =>
    entry.title.toLowerCase().includes(words);
  const coming = pending.filter(match);
  const shown = entries.filter(match);
  const left = totals.earned - totals.spent;

  return (
    <>
      <PageHeading
        title="Finances"
        action={
          <WriteOnly>
            <Button
              type="button"
              variant="admin-cta"
              size="admin-lg"
              onClick={() => setEditing("new")}
            >
              <Plus className="size-4" />
              Add
            </Button>
          </WriteOnly>
        }
      />

      <dl className={cn(PANEL, "grid grid-cols-2 bg-white")}>
        <Figure
          label="What we have now"
          value={rupees(totals.balance)}
          tone={totals.balance < 0 ? "bad" : undefined}
          big
        />
        <Figure label="Pending" value={rupees(totals.pending)} big />
      </dl>

      {coming.length ? (
        <section aria-label="Pending" className="mt-6">
          <h2 className="mb-3 text-sm font-semibold">Pending</h2>
          <Entries entries={coming} onEdit={setEditing} />
        </section>
      ) : null}

      <section aria-label="Month" className="mt-6">
        <div className="mb-3 -ml-2 flex">{monthNav}</div>
        <dl className={cn(PANEL, "mb-3 grid grid-cols-3 bg-white")}>
          <Figure label="Earned" value={rupees(totals.earned)} />
          <Figure label="Spent" value={rupees(totals.spent)} />
          <Figure
            label={left < 0 ? "Burn" : "No burn, left over"}
            value={rupees(Math.abs(left))}
            tone={left < 0 ? "bad" : left > 0 ? "good" : undefined}
          />
        </dl>
        {shown.length ? (
          <Entries entries={shown} onEdit={setEditing} />
        ) : words ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            Nothing matches in this month.
          </p>
        ) : (
          <EmptyState
            icon={Wallet}
            title="Nothing logged this month"
            description="Income and expenses show up here."
          />
        )}
      </section>

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" || !editing ? "Add entry" : "Edit entry"}
      >
        {editing ? (
          <EntryForm
            entry={editing === "new" ? null : editing}
            today={today}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

function Figure({
  label,
  value,
  tone,
  big,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
  big?: boolean;
}) {
  return (
    <div className="min-w-0 border-l border-black/[0.07] px-3 py-3.5 first:border-l-0 sm:px-5 sm:py-4">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd
        className={cn(
          "font-display mt-1 font-semibold tracking-[-0.03em] break-words tabular-nums",
          big ? "text-lg sm:text-2xl" : "text-sm sm:text-lg",
          tone === "good" && "text-gd-green-ink",
          tone === "bad" && "text-red-700",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function Entries({
  entries,
  onEdit,
}: {
  entries: MoneyEntry[];
  onEdit: (entry: MoneyEntry) => void;
}) {
  return (
    <ul
      className={cn(
        PANEL,
        "divide-y divide-black/[0.06] overflow-hidden bg-white",
      )}
    >
      {entries.map((entry) => (
        <Entry key={entry.id} entry={entry} onEdit={() => onEdit(entry)} />
      ))}
    </ul>
  );
}

function Entry({ entry, onEdit }: { entry: MoneyEntry; onEdit: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const waiting = entry.kind === "pending";

  const receive = () =>
    start(async () => {
      const result = await receiveMoney(entry.id).catch(() => null);
      if (result?.ok) toast.success("Added to income");
      else toast.error(result?.error ?? "It was not saved. Try again.");
    });
  const remove = () =>
    start(async () => {
      const result = await deleteMoney(entry.id).catch(() => null);
      if (result?.ok) setAsking(false);
      else toast.error(result?.error ?? "It was not deleted. Try again.");
    });

  return (
    <li className="flex min-h-13 items-center gap-3 px-4 py-2 text-[13px]">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium [overflow-wrap:anywhere]">
          {entry.title}
        </span>
        <span className="text-muted-foreground block tabular-nums">
          {dayLabel(entry.day)}
          {waiting ? ` ${entry.day.slice(0, 4)}` : ""}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-sm font-medium tabular-nums",
          entry.kind === "income" && "text-gd-green-ink",
        )}
      >
        {entry.kind === "expense" ? "-" : entry.kind === "income" ? "+" : ""}
        {rupees(entry.amount)}
      </span>
      <WriteOnly>
        {waiting ? (
          <Button
            type="button"
            variant="outline"
            className="h-10 md:h-8"
            disabled={busy}
            onClick={receive}
          >
            {busy && !asking ? <Spinner /> : null}
            Received
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Options for ${entry.title}`}
              className="text-muted-foreground -mr-2 size-10 md:size-8"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-36">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setAsking(true)}
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </WriteOnly>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={`Delete ${entry.title}?`}
        note={`${rupees(entry.amount)} is taken out of the numbers too.`}
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </li>
  );
}

function EntryForm({
  entry,
  today,
  onDone,
}: {
  entry: MoneyEntry | null;
  today: string;
  onDone: () => void;
}) {
  const [values, setValues] = useState<MoneyInput>({
    kind: entry?.kind ?? "income",
    title: entry?.title ?? "",
    amount: entry ? entry.amount.toLocaleString("en-US") : "",
    day: entry?.day ?? today,
  });
  const [problem, setProblem] = useState("");
  const [saving, start] = useTransition();
  const set = (next: Partial<MoneyInput>) => {
    setProblem("");
    setValues((now) => ({ ...now, ...next }));
  };

  const save = () =>
    start(async () => {
      const result = await saveMoney(entry?.id ?? null, values).catch(
        () => null,
      );
      if (!result?.ok)
        return setProblem(result?.error ?? "It was not saved. Try again.");
      toast.success("Saved");
      onDone();
    });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) save();
      }}
    >
      <ToggleGroup
        type="single"
        aria-label="Type"
        value={values.kind}
        onValueChange={(kind) => {
          if (kind) set({ kind: kind as MoneyKind });
        }}
        className="bg-muted w-full gap-0.5 rounded-lg p-0.5"
      >
        {MONEY_KINDS.map((kind) => (
          <ToggleGroupItem
            key={kind}
            value={kind}
            className="text-muted-foreground data-[state=on]:bg-gd-green/20 data-[state=on]:text-gd-green-ink h-9 flex-1 rounded-md text-[13px] md:h-7"
          >
            {MONEY_LABEL[kind]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Amount in rupees" htmlFor="money-amount">
          <Input
            id="money-amount"
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            maxLength={24}
            value={values.amount}
            onChange={(event) => set({ amount: event.target.value })}
            className="h-9 tabular-nums md:h-8"
          />
        </FormField>
        <FormField label={values.kind === "pending" ? "Expected on" : "Date"}>
          <DatePicker
            label="Date"
            value={values.day}
            to={values.kind === "pending" ? undefined : today}
            onChange={(day) => {
              if (day) set({ day });
            }}
          />
        </FormField>
      </div>
      <FormField label="Title" htmlFor="money-title">
        <Input
          id="money-title"
          autoComplete="off"
          maxLength={200}
          value={values.title}
          onChange={(event) => set({ title: event.target.value })}
          className="h-9 md:h-8"
        />
      </FormField>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={saving}>
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
