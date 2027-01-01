"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Briefcase,
  CalendarDays,
  ChevronDown,
  CircleUserRound,
  FileText,
  FolderKanban,
  Globe,
  Handshake,
  KeyRound,
  LayoutList,
  LogIn,
  Megaphone,
  MessagesSquare,
  Search,
  ShieldCheck,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { Choose } from "@/components/admin/sales/controls";
import { SalesHeading } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActivityFilters } from "@/data/activity";
import {
  describe,
  fieldName,
  valueText,
  type ActivityRow,
  type Names,
} from "@/lib/activity/describe";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  Account: LogIn,
  Tasks: LayoutList,
  Projects: FolderKanban,
  Hiring: UserPlus,
  Sales: Briefcase,
  Clients: Handshake,
  Team: CircleUserRound,
  Chat: MessagesSquare,
  Announcements: Megaphone,
  Planning: CalendarDays,
  Finances: Wallet,
  Contracts: FileText,
  Bookings: CalendarDays,
  Website: Globe,
  Company: Briefcase,
  Confidential: ShieldCheck,
  "Rule book": FileText,
  Notes: FileText,
  Other: KeyRound,
};

const ZONE = "Asia/Karachi";
const dayOf = (at: string) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: ZONE });

function dayHeading(key: string) {
  const today = dayOf(new Date().toISOString());
  const yesterday = dayOf(new Date(Date.now() - 86_400_000).toISOString());
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return new Date(`${key}T12:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const timeOf = (at: string) =>
  new Date(at).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: ZONE,
  });

export function ActivityScreen({
  rows,
  names,
  people,
  more,
  filters,
  areas,
}: {
  rows: ActivityRow[];
  names: Names;
  people: { id: string; name: string; outside: boolean }[];
  more: boolean;
  filters: ActivityFilters;
  areas: string[];
}) {
  const router = useRouter();
  const path = usePathname();
  const [search, setSearch] = useState(filters.search ?? "");

  const go = (next: Partial<ActivityFilters>) => {
    const merged = { ...filters, ...next, before: next.before ?? null };
    const query = new URLSearchParams();
    if (merged.person) query.set("person", merged.person);
    if (merged.area) query.set("area", merged.area);
    if (merged.search) query.set("q", merged.search);
    if (merged.before) query.set("before", String(merged.before));
    router.push(`${path}${query.size ? `?${query}` : ""}`);
  };

  const days: [string, ActivityRow[]][] = [];
  for (const row of rows) {
    const key = dayOf(row.at);
    const last = days[days.length - 1];
    if (last?.[0] === key) last[1].push(row);
    else days.push([key, [row]]);
  }
  const filtered = Boolean(filters.person || filters.area || filters.search);

  return (
    <div className="mx-auto max-w-4xl">
      <SalesHeading
        title="Activity log"
        below="Everything that happens in the dashboard, newest first. Only you can see this page."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
        <Choose
          label="Person"
          value={filters.person ?? ""}
          onChange={(value) => go({ person: value || null })}
          options={[
            { value: "", label: "Everyone" },
            ...people.map((person) => ({
              value: person.id,
              label: person.outside ? `${person.name} (outside)` : person.name,
            })),
          ]}
        />
        <Choose
          label="Area"
          value={filters.area ?? ""}
          onChange={(value) => go({ area: value || null })}
          options={[
            { value: "", label: "All areas" },
            ...areas.map((area) => ({ value: area, label: area })),
          ]}
        />
        <form
          className="relative"
          onSubmit={(event) => {
            event.preventDefault();
            go({ search: search.trim() || null });
          }}
        >
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search names, titles, values"
            aria-label="Search the log"
            className="pl-9"
          />
        </form>
      </div>

      {days.length ? (
        <div className="space-y-8">
          {days.map(([key, list]) => (
            <section key={key}>
              <h2 className="text-muted-foreground mb-2 text-[13px] font-medium">
                {dayHeading(key)}
              </h2>
              <ul className="bg-muted divide-background divide-y rounded-2xl">
                {list.map((row) => (
                  <Entry key={row.id} row={row} names={names} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground bg-muted rounded-2xl px-5 py-10 text-center text-[14px]">
          {filtered
            ? "Nothing matches. Try another person, area or word."
            : "Nothing yet. Everything people do in the dashboard shows up here."}
        </p>
      )}

      <div className="mt-6 flex justify-center gap-2">
        {filters.before || filtered ? (
          <Button asChild variant="ghost" size="lg">
            <Link href={path}>Back to the newest</Link>
          </Button>
        ) : null}
        {more && rows.length ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => go({ before: rows[rows.length - 1].id })}
          >
            Show older
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Entry({ row, names }: { row: ActivityRow; names: Names }) {
  const [open, setOpen] = useState(false);
  const Icon = ICONS[row.area] ?? KeyRound;
  const sentence = describe(row, names);
  const changes = Object.entries(row.changes ?? {});
  const extra = Object.entries(row.details ?? {}).filter(
    ([key]) => !["count", "examples", "fields", "device"].includes(key),
  );
  const canOpen = changes.length > 0 || extra.length > 0;

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="bg-background text-muted-foreground mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-6 break-words">
            <span className="font-semibold">{sentence.who}</span>
            {row.outside ? (
              <span className="text-muted-foreground"> (outside the team)</span>
            ) : null}{" "}
            {sentence.text}
          </p>
          <p className="text-muted-foreground text-[12.5px] leading-5">
            {timeOf(row.at)} · {row.area}
          </p>
          {canOpen ? (
            <button
              type="button"
              onClick={() => setOpen((was) => !was)}
              className="text-muted-foreground hover:text-foreground mt-1 inline-flex items-center gap-1 text-[12.5px]"
            >
              <ChevronDown
                className={cn("size-3.5 transition-transform", open && "rotate-180")}
              />
              {open ? "Hide details" : "Show what changed"}
            </button>
          ) : null}
          {open ? (
            <dl className="bg-background mt-2 grid gap-x-4 gap-y-1.5 rounded-xl px-3 py-2.5 text-[13px] sm:grid-cols-[9rem_minmax(0,1fr)]">
              {changes.map(([field, [was, now]]) => (
                <div key={field} className="contents">
                  <dt className="text-muted-foreground">{fieldName(field)}</dt>
                  <dd className="min-w-0 break-words">
                    {row.action === "added" ? (
                      valueText(now, names)
                    ) : row.action === "removed" ? (
                      <span className="line-through">{valueText(was, names)}</span>
                    ) : (
                      <>
                        <span className="text-muted-foreground line-through">
                          {valueText(was, names)}
                        </span>{" "}
                        → {valueText(now, names)}
                      </>
                    )}
                  </dd>
                </div>
              ))}
              {extra.map(([key, value]) => (
                <div key={key} className="contents">
                  <dt className="text-muted-foreground">{fieldName(key)}</dt>
                  <dd className="min-w-0 break-words">{valueText(value, names)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>
    </li>
  );
}
