"use client";

import Link from "next/link";
import { useState } from "react";
import { Pencil, Send } from "lucide-react";

import {
  BookingActions,
  bookingTime,
  shortDate,
} from "@/components/admin/hiring/booking";
import { ConnectCalendar, HoursDialog } from "@/components/admin/hiring/hours";
import { EmailTemplatesDialog } from "@/components/admin/hiring/email-templates";
import { ScoreChip } from "@/components/admin/hiring/interviews";
import { useReturnNotice } from "@/components/admin/hiring/parts";
import { Pills } from "@/components/admin/sales/controls";
import { Button } from "@/components/ui/button";
import type {
  ApplicationRow,
  BookingRow,
  CampaignRow,
  Interviewer,
  Scheduling,
} from "@/data/hiring";
import { dayKey, formatDateKey } from "@/lib/booking/schedule";
import { hoursText } from "@/lib/hiring/fields";

// What coming back from Google means (?calendar=...).
const CONNECTED: Record<string, [ok: boolean, text: string]> = {
  connected: [true, "Your calendar is connected. Now set your hours."],
  refused: [false, "The calendar was not connected."],
  expired: [false, "That took too long. Press Connect again."],
  failed: [false, "Google did not finish the connection. Try again."],
  "no-key": [false, "The server is missing its encryption key."],
  "no-google": [false, "The server is missing its Google keys."],
};

type Row = { item: BookingRow; who: ApplicationRow };

export function InterviewsTab({
  campaign,
  applications,
  scheduling,
  canEdit,
  base,
  now,
  waiting,
  onInvite,
  onPeople,
}: {
  campaign: CampaignRow;
  applications: ApplicationRow[];
  scheduling: Scheduling;
  canEdit: boolean;
  // "/hiring" here, "/portal/hiring" on the portal.
  base: string;
  now: number;
  // How many shortlisted people have no invite yet.
  waiting: number;
  onInvite: () => void;
  // Opens the People tab, when this person has one.
  onPeople: (() => void) | null;
}) {
  const [writing, setWriting] = useState(false);
  const [who, setWho] = useState("all");
  useReturnNotice("calendar", CONNECTED);
  const may = scheduling.mayInvite;

  const all: Row[] = applications.flatMap((row) =>
    row.bookings
      .filter((item) => item.status !== "cancelled")
      .map((item) => ({ item, who: row })),
  );
  const names = new Map(
    all.map(({ item }) => [item.interviewerId, item.interviewerName]),
  );
  const shown =
    who === "all" || !names.has(who)
      ? all
      : all.filter(({ item }) => item.interviewerId === who);
  const at = ({ item }: Row) => new Date(item.startsAt ?? 0).getTime();
  const over = ({ item }: Row) => new Date(item.endsAt ?? 0).getTime() <= now;
  const booked = shown
    .filter(({ item }) => item.status === "booked")
    .sort((a, b) => at(a) - at(b));
  const coming = booked.filter((row) => !over(row));
  const held = booked.filter(over).reverse();
  const invited = shown.filter(({ item }) => item.status === "invited");

  return (
    <div className="space-y-8">
      {may ? (
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] leading-6 font-medium">Interviewers</h2>
            {onPeople ? (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={onPeople}
              >
                Add interviewer
              </Button>
            ) : null}
          </div>
          <ul className="bg-muted divide-border divide-y rounded-2xl px-4 sm:px-5">
            {scheduling.interviewers.map((person) => (
              <InterviewerRow
                key={person.id}
                person={person}
                campaign={campaign}
                scheduling={scheduling}
                back={`${base}/${campaign.id}?tab=interviews`}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] leading-6 font-medium">Booked</h2>
          {may ? (
            <div className="flex flex-wrap gap-2">
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => setWriting(true)}
                >
                  <Pencil data-icon="inline-start" />
                  Edit templates
                </Button>
              ) : null}
              {waiting ? (
                <Button type="button" size="lg" onClick={onInvite}>
                  <Send data-icon="inline-start" />
                  Invite shortlisted ({waiting})
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {names.size > 1 ? (
          <div className="mb-4">
            <Pills
              label="Interviewer"
              value={names.has(who) ? who : "all"}
              onChange={setWho}
              options={[
                { value: "all", label: "Everyone" },
                ...[...names].map(([id, name]) => ({ value: id, label: name })),
              ]}
            />
          </div>
        ) : null}

        {coming.length ? (
          <div className="space-y-5">
            {byDay(coming).map(([date, rows]) => (
              <div key={date}>
                <h3 className="text-muted-foreground mb-1.5 text-[13px] leading-5">
                  {formatDateKey(date)}
                </h3>
                <ul className="space-y-1.5">
                  {rows.map((row) => (
                    <BookedRow
                      key={row.item.id}
                      row={row}
                      lead={bookingTime(row.item)}
                      base={`${base}/${campaign.id}`}
                      may={may}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-[14px] leading-6">
            Nobody has booked a time yet.
          </p>
        )}
      </section>

      {invited.length ? (
        <section>
          <h2 className="mb-2 text-[15px] leading-6 font-medium">
            Invited, no time picked yet
          </h2>
          <ul className="space-y-1.5">
            {invited.map((row) => (
              <BookedRow
                key={row.item.id}
                row={row}
                lead={`Until ${shortDate(row.item.toDate)}`}
                base={`${base}/${campaign.id}`}
                may={may}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {held.length ? (
        <section>
          <h2 className="mb-2 text-[15px] leading-6 font-medium">Held</h2>
          <ul className="space-y-1.5">
            {held.map((row) => (
              <BookedRow
                key={row.item.id}
                row={row}
                lead={shortDate(row.item.startsAt ?? row.item.createdAt)}
                base={`${base}/${campaign.id}`}
                may={may}
                over
              />
            ))}
          </ul>
        </section>
      ) : null}

      <EmailTemplatesDialog
        open={writing}
        onClose={() => setWriting(false)}
        campaign={campaign}
        sender={scheduling.sender}
      />
    </div>
  );
}

function byDay(rows: Row[]) {
  const days = new Map<string, Row[]>();
  for (const row of rows) {
    const date = dayKey(row.item.startsAt ?? 0, row.item.timezone);
    days.set(date, [...(days.get(date) ?? []), row]);
  }
  return [...days];
}

function BookedRow({
  row: { item, who },
  lead,
  base,
  may,
  over = false,
}: {
  row: Row;
  // The time, or the last day to pick one.
  lead: string;
  base: string;
  may: boolean;
  over?: boolean;
}) {
  return (
    <li className="bg-muted hover:bg-secondary relative grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 rounded-2xl px-4 py-2.5 transition-colors duration-150 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:px-5">
      <p className="text-[14px] leading-5 tabular-nums max-sm:col-start-1">
        {lead}
      </p>
      <div className="min-w-0 max-sm:col-start-1">
        <Link
          href={`${base}/${who.id}?tab=interview`}
          prefetch={false}
          className="focus-visible:after:ring-gd-green block truncate text-[15px] leading-6 font-medium outline-none! after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
        >
          {who.fullName}
        </Link>
        <p className="text-muted-foreground truncate text-[13px] leading-[18px]">
          {item.durationMinutes} min with {item.interviewerName}
        </p>
      </div>
      <div className="max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
        {over ? (
          who.averageScore !== null ? (
            <ScoreChip score={who.averageScore} />
          ) : (
            <span className="text-muted-foreground text-[13px]">No score</span>
          )
        ) : (
          <BookingActions item={item} name={who.fullName} may={may} />
        )}
      </div>
    </li>
  );
}

function InterviewerRow({
  person,
  campaign,
  scheduling,
  back,
}: {
  person: Interviewer;
  campaign: CampaignRow;
  scheduling: Scheduling;
  back: string;
}) {
  const [editing, setEditing] = useState(false);
  const mine = person.isMe ? scheduling.myCalendar : null;
  const connected = person.isMe
    ? Boolean(mine && !mine.problem)
    : Boolean(person.calendarEmail);
  const times = person.hours ? hoursText(person.hours.week) : "";
  const status = !connected
    ? person.isMe
      ? mine
        ? "Google signed your calendar out. Connect it again so people can book you."
        : "Connect your calendar so people only book you when you are free."
      : "Has not connected a calendar yet"
    : times
      ? `${times}, ${person.hours?.minutes} min each`
      : person.isMe
        ? "Set when people can book you."
        : "Has not set hours yet";

  return (
    <li className="flex flex-col gap-x-4 gap-y-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-[14px] leading-5 font-medium">
          {person.name}
          {person.isMe ? " (you)" : ""}
        </p>
        <p className="text-muted-foreground text-[13px] leading-5">{status}</p>
      </div>
      {person.isMe ? (
        <div className="shrink-0">
          {connected ? (
            <Button
              type="button"
              variant={person.hours ? "outline" : "default"}
              size="lg"
              onClick={() => setEditing(true)}
            >
              {person.hours ? "Edit hours" : "Set your hours"}
            </Button>
          ) : (
            <ConnectCalendar back={back} again={Boolean(mine)} />
          )}
          <HoursDialog
            open={editing}
            onClose={() => setEditing(false)}
            campaignId={campaign.id}
            mine={person.hours}
            scheduling={scheduling}
          />
        </div>
      ) : null}
    </li>
  );
}
