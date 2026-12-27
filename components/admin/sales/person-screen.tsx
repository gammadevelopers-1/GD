"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useState } from "react";
import {
  CalendarPlus,
  ChevronRight,
  Flame,
  Link2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";

import { useCanChange, useTab, WriteOnly } from "@/components/admin/can-change";
import {
  removePerson,
  saveNotes,
  savePerson,
  setOwner,
  setWarm,
} from "@/app/(admin)/sales/actions";
import { ask } from "@/components/admin/sales/ask";
import { Choose, ConfirmDialog } from "@/components/admin/sales/controls";
import { DocBox } from "@/components/admin/sales/doc-box";
import { EditRow, Row } from "@/components/admin/sales/edit-row";
import {
  ProfileCell,
  StageCell,
  StarCell,
  TemperatureCell,
  type Quick,
} from "@/components/admin/sales/lead-cells";
import { LeadWalk } from "@/components/admin/sales/lead-walk";
import { LinkEventDialog } from "@/components/admin/sales/link-event";
import { NextStep } from "@/components/admin/sales/next-step";
import {
  FlagBadge,
  Nothing,
  Panel,
  Problem,
  profileTint,
  StatusPill,
} from "@/components/admin/sales/parts";
import { ResultFacts } from "@/components/admin/sales/result-facts";
import { ShareBrief } from "@/components/admin/sales/share-brief";
import { ActionItems } from "@/components/admin/sales/steps";
import { useMoveLead } from "@/components/admin/sales/use-move-lead";
import { useSave } from "@/components/admin/sales/use-save";
import { HoverLink } from "@/components/admin/link-wait";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { dayKey, formatShortDay, formatTime } from "@/lib/booking/schedule";
import { notesOf } from "@/lib/sales/brief";
import { roleText } from "@/lib/sales/stages";
import { money, shortDay } from "@/lib/sales/status";
import type {
  Call,
  LeadEvent,
  Person,
  PersonPage,
  SalesOptions,
} from "@/lib/sales/types";
import type { PersonInput } from "@/lib/sales/validate";
import { cn } from "@/lib/utils";

type Keep = (change: Partial<PersonInput>) => ReturnType<typeof savePerson>;

export function PersonScreen({
  page,
  options,
  now,
  canRemove,
  everyone,
}: {
  page: PersonPage;
  options: SalesOptions;
  now: number;
  canRemove: boolean;
  // Only a Super Admin can give a lead to someone else.
  everyone: boolean;
}) {
  const { person, meetings, steps, files, notes } = page;
  const met = meetings.find((call) => call.resultAt);
  const { today, team } = options;
  const router = useRouter();
  const [removing, setRemoving] = useState(false);
  const [linking, setLinking] = useState(false);
  const canChange = useCanChange();
  const seesCampaigns = useTab("sales_campaigns").see;
  const seesPipeline = useTab("sales_pipeline").see;
  const seesWarm = useTab("sales_warm").see;
  const onLink =
    options.google && canChange ? () => setLinking(true) : undefined;
  const { pending, problem, save } = useSave();
  const { save: saveOne } = useSave();
  const { move, dialog } = useMoveLead();
  const quick: Quick = (work, notice, soon) =>
    saveOne(work, { notice, soon, loud: true });
  const keep: Keep = (change) => savePerson(person.id, change);

  const profile = options.profiles.find((item) => item.id === person.profileId);
  const booked = meetings.find((call) => call.status === "booked") ?? null;
  const last =
    booked ?? meetings.find((call) => call.status !== "cancelled") ?? null;
  const role = [roleText(person), person.company].filter(Boolean).join(", ");
  const name = person.fullName || "No name";
  const home =
    (person.warm && !person.campaignId && seesWarm) ||
    (!seesCampaigns && !seesPipeline && seesWarm)
      ? { href: "/sales/warm", label: "Warm leads" }
      : !seesCampaigns
        ? seesPipeline
          ? { href: "/sales/pipeline", label: "Pipeline" }
          : { href: "/sales", label: "Alerts" }
        : person.campaignId
          ? {
              href: `/sales/campaigns/${person.campaignId}`,
              label: person.campaign || "Untitled campaign",
            }
          : { href: "/sales/campaigns", label: "Campaigns" };

  return (
    <div className="mx-auto max-w-6xl">
      <LeadWalk id={person.id} back={home}>
        <ShareBrief
          kind="lead"
          target={person.id}
          token={person.shareToken ?? null}
        />
        {canRemove || canChange ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="More"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              {canChange ? (
                <DropdownMenuItem
                  onSelect={() =>
                    quick(
                      () => setWarm(person.id, !person.warm),
                      person.warm
                        ? "Removed from Warm leads"
                        : "Added to Warm leads",
                    )
                  }
                >
                  <Flame />
                  {person.warm ? "Remove from Warm leads" : "Add to Warm leads"}
                </DropdownMenuItem>
              ) : null}
              {canRemove ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setRemoving(true)}
                >
                  <Trash2 />
                  Remove from Sales
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </LeadWalk>

      <header
        className={cn(
          "grid gap-x-10 gap-y-5 rounded-2xl p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center",
          profile ? profileTint(profile.color) : "bg-muted",
        )}
      >
        <div className="min-w-0">
          <NameLine
            name={person.fullName}
            onSave={(fullName) => keep({ fullName })}
          >
            <StarCell
              lead={person}
              timezone={options.settings.timezone}
              quick={quick}
              className="size-8 [&_svg]:size-5"
            />
          </NameLine>
          {role ? (
            <p className="text-muted-foreground mt-0.5 text-[15px] leading-6 break-words">
              {role}
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <StageCell
              solid
              lead={person}
              today={today}
              quick={quick}
              onMove={move}
            />
            <TemperatureCell solid lead={person} quick={quick} />
            <ProfileCell solid lead={person} options={options} quick={quick} />
            <FlagBadge lead={person} />
          </div>
        </div>
        <NextStep
          person={person}
          call={booked}
          last={last}
          steps={steps}
          options={options}
          now={now}
          onLink={onLink}
        />
      </header>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
        <DocBox
          id={`notes:${person.id}`}
          title="Notes"
          initial={notesOf(notes, person, files)}
          rev={page.notesRev}
          edited={{ by: page.notesBy, at: page.notesAt }}
          timezone={options.settings.timezone}
          personId={person.id}
          placeholder="What was said on LinkedIn, what they need and what to talk about. Drop files here too."
          onSave={(doc, seen) => saveNotes(person.id, doc, seen)}
          className="h-[70dvh] min-h-[28rem] rounded-2xl lg:sticky lg:top-[calc(4.5rem+var(--notice))] lg:h-[calc(100dvh-6rem-var(--notice))]"
        />

        <aside className="min-w-0 space-y-4">
          {met ? (
            <LastMeeting call={met} timezone={options.settings.timezone} />
          ) : null}
          <Meetings
            meetings={meetings}
            personId={person.id}
            again={person.flag === "no_show"}
            timezone={options.settings.timezone}
            now={now}
            onLink={onLink}
          />
          <ActionItems
            soft
            steps={steps}
            personId={person.id}
            meetingId={null}
            team={team}
            today={today}
          />
          <Details person={person} keep={keep} />
          <CameFrom
            person={person}
            meetings={meetings}
            options={options}
            keep={keep}
            canGive={everyone && canChange}
          />
          <History
            events={page.events ?? []}
            timezone={options.settings.timezone}
          />
        </aside>
      </div>

      {dialog}
      <LinkEventDialog
        open={linking}
        onClose={() => setLinking(false)}
        personId={person.id}
        timezone={options.settings.timezone}
        now={now}
      />
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        question={`Remove ${name} from Sales?`}
        confirm="Remove"
        pending={pending}
        problem={problem?.message}
        onConfirm={() =>
          save(() => removePerson(person.id), {
            notice: "Removed",
            done: () => router.push(home.href),
          })
        }
      />
    </div>
  );
}

function NameLine({
  name,
  onSave,
  children,
}: {
  name: string;
  onSave: (name: string) => ReturnType<typeof savePerson>;
  children: React.ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const { pending, problem, setProblem, save } = useSave();
  const close = () => {
    setDraft(null);
    setProblem(null);
  };

  if (draft !== null)
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim() === name) return close();
          save(() => onSave(draft.trim()), {
            notice: "Name saved",
            done: close,
          });
        }}
      >
        <Input
          aria-label="Name"
          value={draft}
          autoFocus
          readOnly={pending}
          maxLength={160}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => event.currentTarget.form?.requestSubmit()}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
          className="h-9 max-w-lg bg-white text-xl font-semibold md:h-8 md:text-xl"
        />
        {problem ? (
          <Problem className="mt-2 max-w-lg">{problem.message}</Problem>
        ) : null}
      </form>
    );

  return (
    <div className="group/name flex items-center gap-1">
      <h1 className="min-w-0 text-2xl leading-8 font-semibold tracking-[-0.03em] break-words">
        {name || "No name"}
      </h1>
      {children}
      <WriteOnly>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Edit name"
          onClick={() => setDraft(name)}
          className="opacity-0 transition-opacity duration-150 group-hover/name:opacity-100 hover:bg-white/70 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Pencil />
        </Button>
      </WriteOnly>
    </div>
  );
}

function Meetings({
  meetings,
  personId,
  again,
  timezone,
  now,
  onLink,
}: {
  meetings: Call[];
  personId: string;
  again: boolean;
  timezone: string;
  now: number;
  onLink?: () => void;
}) {
  const open = meetings.some((call) => call.status === "booked");
  const canChange = useCanChange();
  const calendar = useTab("sales_calendar");
  return (
    <Panel
      soft
      title="Meetings"
      action={
        open || !canChange ? null : (
          <div className="flex gap-1">
            {onLink ? (
              <Button type="button" variant="ghost" size="sm" onClick={onLink}>
                <Link2 data-icon="inline-start" />
                Link booking
              </Button>
            ) : null}
            {calendar.change ? (
              <Button asChild variant="ghost" size="sm">
                <HoverLink href={`/sales/calendar?person=${personId}`}>
                  <CalendarPlus data-icon="inline-start" />
                  {again ? "Reschedule" : "Book"}
                </HoverLink>
              </Button>
            ) : null}
          </div>
        )
      }
    >
      {meetings.length ? (
        <ul className="-mx-2 -mt-2 -mb-1.5 space-y-0.5">
          {meetings.map((call) => (
            <MeetingRow
              key={call.id}
              call={call}
              timezone={timezone}
              now={now}
            />
          ))}
        </ul>
      ) : (
        <Nothing>None yet.</Nothing>
      )}
    </Panel>
  );
}

function MeetingRow({
  call,
  timezone,
  now,
}: {
  call: Call;
  timezone: string;
  now: number;
}) {
  const calendar = useTab("sales_calendar");
  const coming =
    call.status === "booked" && new Date(call.endsAt).getTime() > now;
  const small =
    "text-muted-foreground hover:text-foreground relative z-10 rounded underline-offset-4 hover:underline";
  return (
    <li className="relative rounded-lg px-2 py-2 transition-colors duration-150 hover:bg-white">
      <div className="flex items-center justify-between gap-3">
        <HoverLink
          href={`/sales/meetings/${call.id}`}
          className="focus-visible:after:ring-gd-green text-sm leading-5 font-medium tabular-nums outline-none! after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2"
        >
          {formatShortDay(call.startsAt, timezone)},{" "}
          {formatTime(call.startsAt, timezone)}
        </HoverLink>
        <span className="flex shrink-0 items-center gap-1">
          <StatusPill call={call} now={now} />
          <ChevronRight className="text-muted-foreground size-4" />
        </span>
      </div>
      {coming ? (
        <p className="mt-1 flex flex-wrap gap-x-3 text-[13px] leading-5">
          {calendar.see ? (
            <HoverLink
              href={`/sales/calendar?date=${dayKey(call.startsAt, timezone)}`}
              className={small}
            >
              Show on calendar
            </HoverLink>
          ) : null}
          {call.googleLink ? (
            <a
              href={call.googleLink}
              target="_blank"
              rel="noopener noreferrer"
              className={small}
            >
              Google Calendar
            </a>
          ) : null}
        </p>
      ) : null}
      {coming && call.syncState === "failed" ? (
        <p className="text-destructive mt-1 text-[13px]">
          Not on Google Calendar
        </p>
      ) : null}
      {call.cancelReason ? (
        <p className="text-muted-foreground mt-1 text-[13px]">
          {call.cancelReason}
        </p>
      ) : null}
    </li>
  );
}

function LastMeeting({ call, timezone }: { call: Call; timezone: string }) {
  const canChange = useCanChange();
  return (
    <Panel
      soft
      title="Last meeting"
      action={
        <div className="flex gap-1">
          {canChange && call.canFill ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => ask({ kind: "result", id: call.id })}
            >
              Change
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm">
            <HoverLink href={`/sales/meetings/${call.id}`}>Open</HoverLink>
          </Button>
        </div>
      }
    >
      <p className="text-muted-foreground -mt-2 mb-2.5 text-[13px] leading-5 tabular-nums">
        {formatShortDay(call.startsAt, timezone)}
        {call.host ? `, with ${call.host}` : ""}
      </p>
      <ResultFacts call={call} short />
    </Panel>
  );
}

const RECENT = 5;

function History({
  events,
  timezone,
}: {
  events: LeadEvent[];
  timezone: string;
}) {
  const [all, setAll] = useState(false);
  if (!events.length) return null;
  const shown = all ? events : events.slice(0, RECENT);
  return (
    <Panel soft title="History">
      <ol className="space-y-3">
        {shown.map((event) => (
          <li key={event.id} className="text-[13px] leading-5">
            <p className="text-sm leading-5 break-words">{event.title}</p>
            {event.body ? (
              <p className="text-muted-foreground line-clamp-3 break-words whitespace-pre-line">
                {event.body}
              </p>
            ) : null}
            <p className="text-muted-foreground text-xs tabular-nums">
              {[
                `${formatShortDay(event.at, timezone)}, ${formatTime(event.at, timezone)}`,
                event.by,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          </li>
        ))}
      </ol>
      {events.length > RECENT ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 -ml-2"
          onClick={() => setAll(!all)}
        >
          {all ? "Show less" : `Show ${events.length - RECENT} more`}
        </Button>
      ) : null}
    </Panel>
  );
}

const shortLink = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/\/+$/, "")
    .replace(/^linkedin\.com\//i, "");

function Details({ person, keep }: { person: Person; keep: Keep }) {
  const link = (label: string, key: keyof PersonInput, value: string) => (
    <EditRow
      label={label}
      value={value}
      shown={shortLink(value)}
      href={value}
      inputMode="url"
      placeholder="Paste the link"
      onSave={(next) => keep({ [key]: next })}
    />
  );
  return (
    <Panel soft title="Details">
      <div className="-my-1">
        <EditRow
          label="Job title"
          value={roleText(person)}
          maxLength={200}
          onSave={(jobTitle) => keep({ jobTitle })}
        />
        <EditRow
          label="Company"
          value={person.company}
          maxLength={200}
          onSave={(company) => keep({ company })}
        />
        <EditRow
          label="Email"
          value={person.email ?? ""}
          href={`mailto:${person.email}`}
          type="email"
          placeholder="name@company.com"
          onSave={(email) => keep({ email })}
        />
        <EditRow
          label="Phone"
          value={person.phone ?? ""}
          href={`tel:${(person.phone ?? "").replace(/[^+\d]/g, "")}`}
          inputMode="tel"
          maxLength={40}
          onSave={(phone) => keep({ phone })}
        />
        <EditRow
          label="Location"
          value={person.location}
          maxLength={200}
          onSave={(location) => keep({ location })}
        />
        {link("LinkedIn", "linkedinUrl", person.linkedinUrl)}
        {link(
          "Co. LinkedIn",
          "companyLinkedinUrl",
          person.companyLinkedinUrl ?? "",
        )}
        {link("Website", "companyWebsite", person.companyWebsite ?? "")}
        <EditRow
          label="Background"
          value={person.background}
          long
          maxLength={8000}
          onSave={(background) => keep({ background })}
        />
        {person.stage === "won" && person.wonValue ? (
          <Row label="Won">
            {[person.wonService, money(person.wonValue, person.wonCurrency)]
              .filter(Boolean)
              .join(", ")}
          </Row>
        ) : null}
        {person.lostReason ? (
          <Row label="Lost because">{person.lostReason}</Row>
        ) : null}
        {person.revisitOn ? (
          <Row label="Revisit on">{shortDay(person.revisitOn)}</Row>
        ) : null}
      </div>
    </Panel>
  );
}

function CameFrom({
  person,
  meetings,
  options,
  keep,
  canGive,
}: {
  person: Person;
  meetings: Call[];
  options: SalesOptions;
  keep: Keep;
  canGive: boolean;
}) {
  const { save } = useSave();
  const canChange = useCanChange();
  const [campaign, showCampaign] = useOptimistic(person.campaignId);
  const [owner, showOwner] = useOptimistic(person.ownerId);
  const campaigns = options.campaigns.filter(
    (item) => !item.archived || item.id === person.campaignId,
  );
  const { timezone } = options.settings;
  const day = (at: string) => shortDay(dayKey(at, timezone));
  const held = meetings.filter((call) => call.status === "done");
  const pick = "h-7! bg-white px-2 text-[13px]";
  const gone = !options.team.some((member) => member.id === person.ownerId);
  return (
    <Panel soft title="Where they came from">
      <div className="-my-1">
        {!canChange ? (
          person.campaign ? (
            <Row label="Campaign">{person.campaign}</Row>
          ) : null
        ) : campaigns.length ? (
          <Row label="Campaign">
            <Choose
              label="Campaign"
              value={campaign ?? ""}
              className={pick}
              onChange={(campaignId) =>
                save(() => keep({ campaignId }), {
                  soon: () => showCampaign(campaignId),
                  notice: "Campaign changed",
                  loud: true,
                })
              }
              options={[
                ...(person.campaignId
                  ? []
                  : [{ value: "", label: "No campaign" }]),
                ...campaigns.map((item) => ({
                  value: item.id,
                  label: item.name || "Untitled campaign",
                })),
              ]}
            />
          </Row>
        ) : null}
        {person.profile ? <Row label="Profile">{person.profile}</Row> : null}
        {canGive ? (
          <Row label="Owner">
            <Choose
              label="Owner"
              value={owner ?? ""}
              className={pick}
              onChange={(id) =>
                save(() => setOwner(person.id, id), {
                  soon: () => showOwner(id),
                  notice: "Owner changed",
                  loud: true,
                })
              }
              options={[
                ...(gone
                  ? [
                      {
                        value: person.ownerId ?? "",
                        label: person.owner ?? "No owner",
                      },
                    ]
                  : []),
                ...options.team.map((member) => ({
                  value: member.id,
                  label: member.name,
                })),
              ]}
            />
          </Row>
        ) : person.owner ? (
          <Row label="Owner">{person.owner}</Row>
        ) : null}
        {held.length ? (
          <Row label={held.length === 1 ? "Met on" : "Last met on"}>
            <HoverLink
              href={`/sales/meetings/${held[0].id}`}
              className="rounded underline-offset-4 outline-none hover:underline focus-visible:underline"
            >
              {day(held[0].startsAt)}
            </HoverLink>
          </Row>
        ) : null}
        {person.requestSentOn ? (
          <Row label="Request sent">{shortDay(person.requestSentOn)}</Row>
        ) : null}
        <Row label="Added on">{day(person.createdAt)}</Row>
      </div>
    </Panel>
  );
}
