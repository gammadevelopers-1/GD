"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Building2,
  CalendarDays,
  CalendarPlus,
  ExternalLink,
  Globe,
  NotebookPen,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  Video,
} from "lucide-react";

import {
  removePerson,
  saveNotes,
  savePerson,
} from "@/app/(admin)/sales/actions";
import { DocBox } from "@/components/admin/sales/doc-box";
import { StarCell } from "@/components/admin/sales/lead-cells";
import {
  Crumbs,
  Fact,
  KindHeader,
  Nothing,
  Panel,
  Problem,
  ProfileBadge,
  RING,
} from "@/components/admin/sales/parts";
import { PersonForm } from "@/components/admin/sales/person-form";
import { StatusPill } from "@/components/admin/sales/week-view";
import { ShareBrief } from "@/components/admin/sales/share-brief";
import { StageControls } from "@/components/admin/sales/stage-controls";
import { ActionItems } from "@/components/admin/sales/steps";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormDialog, ConfirmButton } from "@/components/admin/sales/controls";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
} from "@/components/ui/item";
import { dayKey, formatShortDay, formatTime } from "@/lib/booking/schedule";
import type { SalesResult } from "@/data/sales";
import { notesOf } from "@/lib/sales/brief";
import { roleText } from "@/lib/sales/stages";
import { money, shortDay } from "@/lib/sales/status";
import type { Call, Person, PersonPage, SalesOptions } from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";
import { cn } from "@/lib/utils";

type Keep = (change: Partial<PersonInput>) => Promise<SalesResult<string>>;

export function PersonScreen({
  page,
  options,
  now,
  canRemove,
}: {
  page: PersonPage;
  options: SalesOptions;
  now: number;
  canRemove: boolean;
}) {
  const { person, meetings, steps, files, notes } = page;
  const { settings, today, team } = options;
  const { timezone } = settings;
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { pending, save } = useSave();
  const keep: Keep = (change) => savePerson(person.id, change);

  const next = meetings
    .filter(
      (call) =>
        call.status === "booked" && new Date(call.endsAt).getTime() > now,
    )
    .at(-1);
  const others = meetings.filter((call) => call !== next);
  const profile = options.profiles.find((item) => item.id === person.profileId);
  const role = [roleText(person), person.company].filter(Boolean).join(", ");
  const name = person.fullName || "No name";

  return (
    <div className="mx-auto max-w-[1400px]">
      <Crumbs
        items={[
          { label: "Campaigns", href: "/sales/campaigns" },
          ...(person.campaignId
            ? [
                {
                  label: person.campaign || "Untitled campaign",
                  href: `/sales/campaigns/${person.campaignId}`,
                },
              ]
            : []),
          { label: name },
        ]}
      />

      <KindHeader kind="person">
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex items-start gap-1.5">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words tabular-nums">
              {name}
            </h1>
            <StarCell
              lead={person}
              quick={(work, notice) => save(work, { notice, loud: true })}
              className="mt-0.5 size-8 [&_svg]:size-5"
            />
          </div>
          {role || profile ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              {role ? (
                <span className="text-muted-foreground max-w-3xl text-sm leading-5">
                  {role}
                </span>
              ) : null}
              {profile ? (
                <ProfileBadge name={profile.name} color={profile.color} />
              ) : null}
            </div>
          ) : null}
        </div>

        <div
          className={cn(
            "flex flex-wrap items-center gap-2",
            pending && "opacity-60",
          )}
        >
          <StageControls person={person} />
          <ShareBrief
            kind="lead"
            target={person.id}
            token={person.shareToken ?? null}
          />
          <Button asChild size="lg">
            <Link
              href={
                next
                  ? `/sales/meetings/${next.id}`
                  : `/sales/calendar?person=${person.id}`
              }
            >
              <CalendarPlus data-icon="inline-start" />
              {next ? "Open meeting" : "Book meeting"}
            </Link>
          </Button>
        </div>
      </KindHeader>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <DocBox
          title="Notes"
          initial={notesOf(notes, person, files)}
          personId={person.id}
          placeholder="What was said on LinkedIn, what they need and what to talk about. Drop files here too."
          onSave={(doc) => saveNotes(person.id, doc)}
          className="h-[72dvh] min-h-[30rem] lg:h-[calc(100dvh-13.5rem)]"
        />

        <aside className="min-w-0 space-y-4">
          <Panel title="Meetings">
            <div className="space-y-3">
              {next ? (
                <NextCall call={next} timezone={timezone} />
              ) : (
                <Nothing>No meeting booked.</Nothing>
              )}
              {others.map((call) => (
                <CallRow
                  key={call.id}
                  call={call}
                  timezone={timezone}
                  now={now}
                />
              ))}
            </div>
          </Panel>

          <ActionItems
            steps={steps}
            personId={person.id}
            meetingId={null}
            team={team}
            today={today}
          />

          <Card className="min-w-0 py-0">
            <CardContent>
              <div className="divide-border divide-y">
                <LinkBox
                  id="link-person"
                  label="LinkedIn profile"
                  icon={UserRound}
                  value={person.linkedinUrl}
                  onSave={(linkedinUrl) => keep({ linkedinUrl })}
                />
                <LinkBox
                  id="link-company"
                  label="Company LinkedIn"
                  icon={Building2}
                  value={person.companyLinkedinUrl ?? ""}
                  onSave={(companyLinkedinUrl) => keep({ companyLinkedinUrl })}
                />
                <LinkBox
                  id="link-website"
                  label="Company website"
                  icon={Globe}
                  value={person.companyWebsite ?? ""}
                  onSave={(companyWebsite) => keep({ companyWebsite })}
                />
              </div>
            </CardContent>
          </Card>

          <Panel
            title="Details"
            action={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEditing(true)}
              >
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
            }
          >
            <Details person={person} options={options} />
          </Panel>

          {canRemove ? (
            <ConfirmButton
              variant="ghost"
              size="lg"
              className="text-muted-foreground hover:text-destructive"
              question={`Remove ${name} from Sales?`}
              confirm="Remove"
              pending={pending}
              onConfirm={() =>
                save(() => removePerson(person.id), {
                  notice: "Removed",
                  loud: true,
                  done: () =>
                    router.push(
                      person.campaignId
                        ? `/sales/campaigns/${person.campaignId}`
                        : "/sales/campaigns",
                    ),
                })
              }
            >
              <Trash2 data-icon="inline-start" />
              Remove from Sales
            </ConfirmButton>
          ) : null}
        </aside>
      </div>

      <FormDialog
        open={editing}
        onClose={() => setEditing(false)}
        title={`Edit ${name}`}
        wide
      >
        <PersonForm
          person={person}
          options={options}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </FormDialog>
    </div>
  );
}

const shortLink = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/\/+$/, "")
    .replace(/^linkedin\.com\//i, "");

function LinkBox({
  id,
  label,
  icon: Icon,
  value,
  onSave,
}: {
  id: string;
  label: string;
  icon: typeof Globe;
  value: string;
  onSave: (value: string) => Promise<SalesResult<string>>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const { pending, problem, save } = useSave();

  const commit = () => {
    if (draft.trim() === value) {
      setEditing(false);
      return;
    }
    save(() => onSave(draft.trim()), {
      notice: draft.trim() ? `${label} saved` : `${label} removed`,
      done: () => setEditing(false),
    });
  };

  const tile = (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-lg",
        value && !editing
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-muted-foreground",
      )}
    >
      <Icon className="size-4" />
    </span>
  );

  if (value && !editing)
    return (
      <div className="group relative flex min-w-0 items-center gap-3 py-2.5">
        {tile}
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">{label}</p>
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              "block truncate rounded text-sm font-semibold group-hover:underline group-hover:underline-offset-4 after:absolute after:inset-0",
              RING,
            )}
          >
            {shortLink(value)}
          </a>
        </div>
        <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Change ${label}`}
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
          className="relative z-10 size-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Pencil />
        </Button>
      </div>
    );

  if (!value && !editing)
    return (
      <div className="flex min-w-0 items-center gap-3 py-2.5">
        {tile}
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
          {label}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setDraft("");
            setEditing(true);
          }}
        >
          <Plus data-icon="inline-start" />
          Add
        </Button>
      </div>
    );

  return (
    <form
      className={cn(
        "flex min-w-0 items-center gap-3 py-2.5",
        pending && "opacity-70",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      {tile}
      <div className="min-w-0 flex-1">
        <Label
          htmlFor={id}
          className="text-muted-foreground text-xs font-normal"
        >
          {label}
        </Label>
        <Input
          id={id}
          value={draft}
          autoFocus={editing}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setDraft(value);
              setEditing(false);
            }
          }}
          placeholder="Paste the link"
          inputMode="url"
          className="mt-0.5 h-8"
        />
        {problem ? (
          <Problem className="mt-1.5">{problem.message}</Problem>
        ) : null}
      </div>
    </form>
  );
}

function Details({
  person,
  options,
}: {
  person: Person;
  options: SalesOptions;
}) {
  const profile = options.profiles.find((item) => item.id === person.profileId);
  const won =
    person.stage === "won" && person.wonValue
      ? `${person.wonService}, ${money(person.wonValue, person.wonCurrency)}`
      : null;
  const facts: [string, React.ReactNode][] = [
    ["Job title", roleText(person)],
    ["Company", person.company],
    ["Location", person.location],
    [
      "Email",
      person.email ? (
        <a
          key="email"
          href={`mailto:${person.email}`}
          className={cn("rounded underline-offset-4 hover:underline", RING)}
        >
          {person.email}
        </a>
      ) : null,
    ],
    ["Phone", person.phone],
    [
      "Our LinkedIn profile",
      profile ? (
        <ProfileBadge key="profile" name={profile.name} color={profile.color} />
      ) : null,
    ],
    [
      "Campaign",
      person.campaignId ? (
        <Link
          key="campaign"
          href={`/sales/campaigns/${person.campaignId}`}
          className={cn("rounded underline-offset-4 hover:underline", RING)}
        >
          {person.campaign || "Untitled campaign"}
        </Link>
      ) : null,
    ],
    ["Background", person.background],
    ["Won", won],
    ["Lost because", person.lostReason],
    ["Revisit on", person.revisitOn ? shortDay(person.revisitOn) : null],
  ];
  const shown = facts.filter(([, value]) => value);
  if (!shown.length) return <Nothing>No details yet.</Nothing>;
  return (
    <dl className="space-y-4">
      {shown.map(([label, value]) => (
        <Fact key={label} label={label}>
          {value}
        </Fact>
      ))}
    </dl>
  );
}

function NextCall({ call, timezone }: { call: Call; timezone: string }) {
  return (
    <div className="rounded-lg border border-blue-800/25 bg-blue-600/[0.06] p-3">
      <p className="text-muted-foreground text-xs">Next meeting</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">
        {formatShortDay(call.startsAt, timezone)},{" "}
        {formatTime(call.startsAt, timezone)}
      </p>
      {call.host ? (
        <p className="text-muted-foreground text-xs">With {call.host}</p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {call.meetUrl ? (
          <Button asChild size="sm">
            <a href={call.meetUrl} target="_blank" rel="noopener noreferrer">
              <Video data-icon="inline-start" />
              Join Google Meet
            </a>
          </Button>
        ) : null}
        <Button asChild variant="outline" size="sm">
          <Link href={`/sales/meetings/${call.id}`}>
            <NotebookPen data-icon="inline-start" />
            Open meeting
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link
            href={`/sales/calendar?date=${dayKey(call.startsAt, timezone)}`}
          >
            <CalendarDays data-icon="inline-start" />
            Show on calendar
          </Link>
        </Button>
        {call.googleLink ? (
          <Button asChild variant="outline" size="sm">
            <a href={call.googleLink} target="_blank" rel="noopener noreferrer">
              <ExternalLink data-icon="inline-start" />
              Google Calendar
            </a>
          </Button>
        ) : null}
      </div>
      {call.syncState === "failed" ? (
        <p className="text-destructive mt-2 text-xs">Not on Google Calendar</p>
      ) : null}
    </div>
  );
}

function CallRow({
  call,
  timezone,
  now,
}: {
  call: Call;
  timezone: string;
  now: number;
}) {
  return (
    <Item variant="outline">
      <ItemContent className="min-w-0">
        <Link
          href={`/sales/meetings/${call.id}`}
          className={cn(
            "rounded text-sm font-semibold tabular-nums underline-offset-4 hover:underline",
            RING,
          )}
        >
          {formatShortDay(call.startsAt, timezone)},{" "}
          {formatTime(call.startsAt, timezone)}
        </Link>
        {call.cancelReason ? (
          <ItemDescription className="line-clamp-none">
            {call.cancelReason}
          </ItemDescription>
        ) : null}
      </ItemContent>
      <ItemActions>
        <StatusPill call={call} now={now} />
      </ItemActions>
    </Item>
  );
}
