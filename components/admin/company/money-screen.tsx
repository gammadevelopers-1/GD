"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Pencil, Plus, Trash2, Wallet } from "lucide-react";

import {
  addCompanyTag,
  deleteCompanyTag,
} from "@/app/(admin)/company/tag-actions";
import {
  deleteMoney,
  receiveMoney,
  saveMoney,
  saveRate,
  saveStartingAmount,
  type MoneyInput,
} from "@/app/(admin)/finances/actions";
import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import { CurrencyPick } from "@/components/admin/clients/payments-dialog";
import { AmountInput } from "@/components/admin/company/amount-input";
import { TagFilter, TagList, TagPicker } from "@/components/admin/company/tags";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmDialog,
  DatePicker,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import {
  DateRangePicker,
  type DayRange,
} from "@/components/admin/work/date-range";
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
import { FOCUS_RING, PANEL } from "@/lib/admin-ui";
import { daysQuery } from "@/lib/company/days";
import {
  CURRENCIES,
  CURRENCY_LABEL,
  formatMoney,
  inCurrency,
  MONEY_KINDS,
  MONEY_LABEL,
  readAmount,
  sumIn,
  typedAmount,
  type Currency,
  type MoneyEntry,
  type MoneyKind,
  type MoneySum,
  type MoneyTotals,
} from "@/lib/company/money";
import type { Tags } from "@/lib/company/tags";
import { useQuery } from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";
import { dayLabel } from "@/lib/work/tasks";

export function MoneyScreen({
  totals,
  rate,
  entries,
  pending,
  range,
  tags,
  tag: savedTag,
  today,
}: {
  totals: MoneyTotals;
  rate: number;
  entries: MoneyEntry[];
  pending: MoneyEntry[];
  range: DayRange;
  tags: Tags;
  tag: string | null;
  today: string;
}) {
  const canChange = useCanChange();
  const router = useRouter();
  const [editing, setEditing] = useState<MoneyEntry | "new" | null>(null);
  const [starting, setStarting] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [show, setShow] = useState<Currency>("USD");
  const [loading, start] = useTransition();
  const [picked, setPicked] = useOptimistic({ range, tag: savedTag });
  const words = useQuery().trim().toLowerCase();
  const match = (entry: MoneyEntry) =>
    `${entry.title} ${entry.tags.join(" ")}`.toLowerCase().includes(words);
  const coming = pending.filter(match);
  const shown = entries.filter(match);

  const total = (sum: MoneySum) => sumIn(sum, show, rate);
  const money = (amount: number) => formatMoney(cents(amount), show);
  const now =
    total(totals.start) + total(totals.income) - total(totals.expense);
  const earned = total(totals.earned);
  const spent = total(totals.spent);
  const left = cents(earned - spent);

  const go = (next: { range: DayRange; tag: string | null }) =>
    start(() => {
      setPicked(next);
      const tag = next.tag ? `&tag=${encodeURIComponent(next.tag)}` : "";
      router.push(`/finances?${daysQuery(next.range)}${tag}`, {
        scroll: false,
      });
    });

  return (
    <>
      <PageHeading
        title="Finances"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Rate key={rate} rate={rate} />
            <ToggleGroup
              type="single"
              aria-label="Show everything in"
              value={show}
              onValueChange={(next) => {
                if (next) setShow(next as Currency);
              }}
              className="bg-muted gap-0.5 rounded-lg p-0.5"
            >
              {CURRENCIES.map((item) => (
                <ToggleGroupItem
                  key={item}
                  value={item}
                  className="text-muted-foreground data-[state=on]:bg-gd-green/20 data-[state=on]:text-gd-green-ink h-9 rounded-md px-3 text-[13px] md:h-7"
                >
                  {item}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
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
          </div>
        }
      />

      <dl className={cn(PANEL, "grid grid-cols-2 bg-white")}>
        <Figure
          label="What we have now"
          value={money(now)}
          tone={now < 0 ? "bad" : undefined}
          big
        >
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
            Started with {money(total(totals.start))}
            <WriteOnly>
              <button
                type="button"
                onClick={() => setStarting(true)}
                className={cn(
                  "text-gd-green-ink rounded font-medium underline-offset-4 hover:underline max-md:py-2",
                  FOCUS_RING,
                )}
              >
                Change
              </button>
            </WriteOnly>
          </p>
        </Figure>
        <Figure label="Pending" value={money(total(totals.pending))} big />
      </dl>

      <div className="mt-6 mb-3 flex flex-wrap items-center gap-2">
        <DateRangePicker
          range={picked.range}
          today={today}
          onChange={(next) => go({ ...picked, range: next })}
          className="h-10 md:h-8"
        />
        {loading ? <Spinner className="text-muted-foreground" /> : null}
      </div>
      <TagFilter
        tags={tags.all}
        value={picked.tag}
        onChange={(tag) => go({ ...picked, tag })}
        onEdit={canChange ? () => setEditingTags(true) : undefined}
      />

      <section
        aria-label="Picked days"
        aria-busy={loading}
        className={cn(
          "transition-opacity duration-150",
          loading && "opacity-60",
        )}
      >
        <dl className={cn(PANEL, "mb-3 grid grid-cols-3 bg-white")}>
          <Figure label="Earned" value={money(earned)} />
          <Figure label="Spent" value={money(spent)} />
          <Figure
            label={left < 0 ? "Burn" : "No burn, left over"}
            value={money(Math.abs(left))}
            tone={left < 0 ? "bad" : left > 0 ? "good" : undefined}
          />
        </dl>
        {shown.length ? (
          <Entries
            entries={shown}
            show={show}
            rate={rate}
            today={today}
            onEdit={setEditing}
          />
        ) : words ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            Nothing matches in these days.
          </p>
        ) : (
          <EmptyState
            icon={Wallet}
            title="Nothing logged in these days"
            description="Income and expenses show up here."
          />
        )}
      </section>

      {coming.length ? (
        <section aria-label="Pending" className="mt-6">
          <h2 className="mb-3 text-sm font-semibold">Pending</h2>
          <Entries
            entries={coming}
            show={show}
            rate={rate}
            today={today}
            onEdit={setEditing}
          />
        </section>
      ) : null}

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" || !editing ? "Add entry" : "Edit entry"}
      >
        {editing ? (
          <EntryForm
            entry={editing === "new" ? null : editing}
            tags={tags.all}
            startTags={savedTag ? [savedTag] : []}
            today={today}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
      <FormDialog
        open={starting}
        onClose={() => setStarting(false)}
        title="Starting amount"
        note="What there was before the first entry here."
      >
        <StartForm start={totals.start} onDone={() => setStarting(false)} />
      </FormDialog>
      <FormDialog
        open={editingTags}
        onClose={() => setEditingTags(false)}
        title="Tags"
        note="Every project is a tag by itself. These are the extra ones."
      >
        <TagList
          tags={tags.own}
          used={(name) =>
            [...entries, ...pending].filter((entry) =>
              entry.tags.includes(name),
            ).length
          }
          word="amount"
          onAdd={addCompanyTag}
          onDelete={deleteCompanyTag}
        />
      </FormDialog>
    </>
  );
}

const cents = (amount: number) => Math.round(amount * 100) / 100;

// Rupees for one dollar, typed by hand. Saved on Enter or when leaving the box.
function Rate({ rate }: { rate: number }) {
  const canChange = useCanChange();
  const [text, setText] = useState(typedAmount(String(rate)));
  const [saving, start] = useTransition();

  const save = () => {
    const next = readAmount(text);
    if (next === rate) return;
    start(async () => {
      const result = await saveRate(text).catch(() => null);
      if (result?.ok) toast.success("Rate saved");
      else {
        setText(typedAmount(String(rate)));
        toast.error(result?.error ?? "The rate was not saved. Try again.");
      }
    });
  };

  return (
    <label className="text-muted-foreground flex items-center gap-1.5 text-[13px] tabular-nums">
      $1 =
      {canChange ? (
        <AmountInput
          aria-label="Rupees for one dollar"
          maxLength={9}
          value={text}
          onChange={setText}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          className="text-foreground h-10 w-18 text-center tabular-nums md:h-8"
        />
      ) : (
        <span className="text-foreground font-medium">{text}</span>
      )}
      PKR
      {saving ? <Spinner /> : null}
    </label>
  );
}

function StartForm({ start, onDone }: { start: MoneySum; onDone: () => void }) {
  const [values, setValues] = useState({
    USD: start.USD ? typedAmount(String(start.USD)) : "",
    PKR: start.PKR ? typedAmount(String(start.PKR)) : "",
  });
  const [problem, setProblem] = useState("");
  const [saving, run] = useTransition();

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        run(async () => {
          const result = await saveStartingAmount(values).catch(() => null);
          if (!result?.ok)
            return setProblem(result?.error ?? "It was not saved. Try again.");
          toast.success("Saved");
          onDone();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {CURRENCIES.map((item, index) => (
          <FormField
            key={item}
            label={CURRENCY_LABEL[item]}
            htmlFor={`start-${item}`}
          >
            <AmountInput
              id={`start-${item}`}
              autoFocus={index === 0}
              placeholder="0"
              value={values[item]}
              onChange={(value) => {
                setProblem("");
                setValues((now) => ({ ...now, [item]: value }));
              }}
              className="h-9 tabular-nums md:h-8"
            />
          </FormField>
        ))}
      </div>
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

function Figure({
  label,
  value,
  tone,
  big,
  children,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
  big?: boolean;
  children?: React.ReactNode;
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
        {children ? (
          <span className="font-body block font-normal tracking-normal">
            {children}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

type Shown = { show: Currency; rate: number; today: string };

function Entries({
  entries,
  onEdit,
  ...shown
}: Shown & {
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
        <Entry
          key={entry.id}
          entry={entry}
          onEdit={() => onEdit(entry)}
          {...shown}
        />
      ))}
    </ul>
  );
}

function Entry({
  entry,
  onEdit,
  show,
  rate,
  today,
}: Shown & { entry: MoneyEntry; onEdit: () => void }) {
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
          {entry.day.slice(0, 4) === today.slice(0, 4)
            ? ""
            : ` ${entry.day.slice(0, 4)}`}
          {entry.tags.length ? (
            <span className="ml-2">{entry.tags.join(", ")}</span>
          ) : null}
        </span>
      </span>
      <span className="shrink-0 text-right tabular-nums">
        <span
          className={cn(
            "block text-sm font-medium",
            entry.kind === "income" && "text-gd-green-ink",
          )}
        >
          {entry.kind === "expense" ? "-" : entry.kind === "income" ? "+" : ""}
          {formatMoney(
            inCurrency(entry.amount, entry.currency, show, rate),
            show,
          )}
        </span>
        {entry.currency === show ? null : (
          <span className="text-muted-foreground block text-xs">
            {formatMoney(entry.amount, entry.currency)}
          </span>
        )}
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
              variant="outline"
              size="icon"
              aria-label={`Options for ${entry.title}`}
              className="text-muted-foreground size-10 md:size-8"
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
        note={`${formatMoney(entry.amount, entry.currency)} is taken out of the numbers too.`}
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </li>
  );
}

function EntryForm({
  entry,
  tags,
  startTags,
  today,
  onDone,
}: {
  entry: MoneyEntry | null;
  tags: string[];
  // The tag the list is filtered by.
  startTags: string[];
  today: string;
  onDone: () => void;
}) {
  const [values, setValues] = useState<MoneyInput>({
    kind: entry?.kind ?? "income",
    title: entry?.title ?? "",
    amount: entry ? typedAmount(String(entry.amount)) : "",
    currency: entry?.currency ?? "USD",
    day: entry?.day ?? today,
    tags: entry?.tags ?? startTags,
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
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Amount" htmlFor="money-amount">
          <AmountInput
            id="money-amount"
            autoFocus
            maxLength={24}
            value={values.amount}
            onChange={(amount) => set({ amount })}
            className="h-9 tabular-nums md:h-8"
          />
        </FormField>
        <FormField label="Currency">
          <CurrencyPick
            value={values.currency}
            onChange={(currency) => set({ currency })}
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
      <TagPicker
        tags={tags}
        value={values.tags}
        onChange={(next) => set({ tags: next })}
      />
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
