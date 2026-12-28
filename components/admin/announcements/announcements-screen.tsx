"use client";

import { useState, useTransition } from "react";
import { ChevronDown, Megaphone, Pencil, Plus, Trash2 } from "lucide-react";

import {
  deleteAnnouncement,
  saveAnnouncement,
} from "@/app/(admin)/announcements/actions";
import { TagChip } from "@/components/admin/company/tags";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import {
  DateRangePicker,
  presets,
  rangeLabel,
  type DayRange,
} from "@/components/admin/work/date-range";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING, PANEL, TONE_SOFT } from "@/lib/admin-ui";
import {
  ANNOUNCEMENT_MAX,
  type Announcement,
  type AnnouncementPerson,
  type AnnouncementTo,
} from "@/lib/company/office";
import { shift } from "@/lib/company/plan";
import { cn } from "@/lib/utils";

const NO_END = "For 30 days";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Karachi",
});

const daysOf = (item: Announcement): DayRange =>
  item.endsOn ? { from: item.startsOn, to: item.endsOn } : null;

function pillsOf(to: AnnouncementTo, people: AnnouncementPerson[]) {
  return [
    ...(to.team ? ["Whole team"] : []),
    ...(to.clients ? ["All clients"] : []),
    ...people
      .filter(
        ({ id, client }) =>
          to.people.includes(id) && !(client ? to.clients : to.team),
      )
      .map((person) => person.name),
  ];
}

function stateOf(item: Announcement, today: string) {
  if (item.startsOn > today) return { label: "Planned", tone: "info" } as const;
  if ((item.endsOn ?? shift("day", item.startsOn, 30)) < today)
    return { label: "Over", tone: "muted" } as const;
  return { label: "Showing", tone: "ok" } as const;
}

export function AnnouncementsScreen({
  announcements,
  people,
  owner,
  today,
}: {
  announcements: Announcement[];
  people: AnnouncementPerson[];
  owner: boolean;
  today: string;
}) {
  const [editing, setEditing] = useState<Announcement | "new" | null>(null);
  const item = editing === "new" ? null : editing;

  return (
    <>
      <PageHeading
        title="Announcements"
        action={
          owner ? (
            <Button
              type="button"
              variant="admin-cta"
              size="admin-lg"
              onClick={() => setEditing("new")}
            >
              <Plus className="size-4" />
              New announcement
            </Button>
          ) : null
        }
      />
      {announcements.length ? (
        <ul
          className={cn(
            PANEL,
            "divide-y divide-black/[0.06] overflow-hidden bg-white",
          )}
        >
          {announcements.map((post) => (
            <Post
              key={post.id}
              item={post}
              people={people}
              owner={owner}
              today={today}
              onEdit={() => setEditing(post)}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Megaphone}
          title="No announcements yet"
          description={
            owner
              ? "Write one, pick who gets it and how long it shows."
              : "News for the team shows up here."
          }
        />
      )}
      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={item ? "Edit announcement" : "New announcement"}
        wide
      >
        {editing ? (
          <WriteForm
            item={item}
            people={people}
            today={today}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

function WriteForm({
  item,
  people,
  today,
  onDone,
}: {
  item: Announcement | null;
  people: AnnouncementPerson[];
  today: string;
  onDone: () => void;
}) {
  const [body, setBody] = useState(item?.body ?? "");
  const [to, setTo] = useState<AnnouncementTo>(
    item?.to ?? { team: true, clients: false, people: [] },
  );
  const [days, setDays] = useState<DayRange>(
    item ? daysOf(item) : { from: today, to: today },
  );
  const [problem, setProblem] = useState("");
  const [sending, start] = useTransition();
  const quick = presets(today).filter(({ label }) =>
    ["Today", "This week"].includes(label),
  );
  const clients = people.filter((person) => person.client);
  const team = people.filter((person) => !person.client);

  const pick = (id: string) =>
    setTo((now) => ({
      ...now,
      people: now.people.includes(id)
        ? now.people.filter((other) => other !== id)
        : [...now.people, id],
    }));

  const send = () =>
    start(async () => {
      setProblem("");
      const result = await saveAnnouncement(item?.id ?? null, {
        body,
        to,
        days,
      }).catch(() => null);
      if (!result?.ok) {
        setProblem(
          result?.error ?? "The announcement was not saved. Try again.",
        );
        return;
      }
      const { told } = result.data;
      const sent = `Sent to ${told} ${told === 1 ? "person" : "people"}`;
      toast.success(item && !told ? "Saved" : sent);
      onDone();
    });

  const row = (
    label: string,
    whole: string,
    all: boolean,
    onAll: () => void,
    list: AnnouncementPerson[],
  ) => (
    <FormField label={label}>
      <div className="flex flex-wrap gap-1.5">
        <TagChip on={all} onClick={onAll}>
          {whole}
        </TagChip>
        {list.map((person) => (
          <TagChip
            key={person.id}
            on={all || to.people.includes(person.id)}
            onClick={() => {
              if (!all) return pick(person.id);
              // From everyone to everyone but this one.
              onAll();
              setTo((now) => ({
                ...now,
                people: [
                  ...now.people.filter(
                    (id) => !list.some((other) => other.id === id),
                  ),
                  ...list
                    .filter((other) => other.id !== person.id)
                    .map((other) => other.id),
                ],
              }));
            }}
          >
            {person.name}
          </TagChip>
        ))}
      </div>
    </FormField>
  );

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim() && !sending) send();
      }}
    >
      <FormField label="Message" htmlFor="announcement">
        <Textarea
          id="announcement"
          autoFocus
          rows={3}
          maxLength={ANNOUNCEMENT_MAX}
          placeholder="25th of December is off"
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </FormField>
      {row(
        "Team",
        "Whole team",
        to.team,
        () => setTo((now) => ({ ...now, team: !now.team })),
        team,
      )}
      {clients.length
        ? row(
            "Clients",
            "All clients",
            to.clients,
            () => setTo((now) => ({ ...now, clients: !now.clients })),
            clients,
          )
        : null}
      <FormField label="Shows on their dashboard">
        <div className="flex flex-wrap items-center gap-1.5">
          {quick.map(({ label, range }) => (
            <TagChip
              key={label}
              on={days?.from === range?.from && days?.to === range?.to}
              onClick={() => setDays(range)}
            >
              {label}
            </TagChip>
          ))}
          <DateRangePicker
            range={days}
            today={today}
            onChange={setDays}
            any={NO_END}
            className="h-10 md:h-8"
          />
        </div>
      </FormField>
      <p className="text-muted-foreground text-[13px]">
        {item
          ? "Only people you add now get an alert and an email."
          : "Everyone you pick gets an alert and an email right away."}
      </p>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="lg"
          disabled={
            sending ||
            !body.trim() ||
            !(to.team || to.clients || to.people.length)
          }
        >
          {sending ? <Spinner data-icon="inline-start" /> : null}
          {item ? "Save" : "Send"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Post({
  item,
  people,
  owner,
  today,
  onEdit,
}: {
  item: Announcement;
  people: AnnouncementPerson[];
  owner: boolean;
  today: string;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const pills = pillsOf(item.to, people);
  const state = stateOf(item, today);

  const remove = () =>
    start(async () => {
      const result = await deleteAnnouncement(item.id).catch(() => null);
      setAsking(false);
      if (result?.ok) toast.success("Announcement deleted");
      else
        toast.error(
          result?.error ?? "The announcement was not deleted. Try again.",
        );
    });

  return (
    <li id={item.id} className="scroll-mt-(--shell-top) text-[13px]">
      <div className="flex min-h-13 items-center gap-3 py-2 pr-3 pl-4">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={cn(
            "flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded text-left text-sm font-medium",
            FOCUS_RING,
          )}
        >
          <ChevronDown
            className={cn(
              "text-muted-foreground size-4 shrink-0 transition-transform duration-150",
              !open && "-rotate-90",
            )}
          />
          <span
            className={
              open
                ? "min-w-0 py-1 leading-6 [overflow-wrap:anywhere] whitespace-pre-line"
                : "truncate"
            }
          >
            {open ? item.body : item.body.replace(/\s+/g, " ")}
          </span>
        </button>
        {owner ? (
          <span className="flex max-w-56 min-w-0 shrink-0 gap-1 max-lg:hidden">
            {pills.slice(0, 2).map((name) => (
              <span
                key={name}
                className="bg-muted text-muted-foreground truncate rounded-full px-2 py-0.5 text-xs font-medium"
              >
                {name}
              </span>
            ))}
            {pills.length > 2 ? (
              <span className="text-muted-foreground py-0.5 text-xs font-medium tabular-nums">
                +{pills.length - 2}
              </span>
            ) : null}
          </span>
        ) : null}
        <span className="text-muted-foreground shrink-0 whitespace-nowrap tabular-nums max-md:hidden">
          {item.endsOn
            ? rangeLabel(daysOf(item), today)
            : timeFormat.format(new Date(item.createdAt))}
        </span>
        {owner ? (
          <>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium max-sm:hidden",
                TONE_SOFT[state.tone],
              )}
            >
              {state.label}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Edit announcement"
              className="text-muted-foreground size-10 shrink-0 md:size-8"
              onClick={onEdit}
            >
              <Pencil />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Delete announcement"
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive size-10 shrink-0 md:size-8"
              onClick={() => setAsking(true)}
            >
              <Trash2 />
            </Button>
          </>
        ) : null}
      </div>
      {open ? (
        <div className="grid gap-3 px-4 pb-4 pl-10">
          <p className="text-muted-foreground tabular-nums">
            Sent {timeFormat.format(new Date(item.createdAt))}
            {item.edited ? ", edited" : ""}
            {owner ? `, to ${pills.join(", ")}` : ""}
          </p>
          {owner ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="text-muted-foreground tabular-nums">
                Read by {item.readers.length} of {item.total}
              </span>
              {item.readers.map((reader) => (
                <span
                  key={reader.id}
                  title={`Read ${timeFormat.format(new Date(reader.readAt))}`}
                  className="flex min-w-0 items-center gap-2"
                >
                  <Face name={reader.name} photo={reader.photo} />
                  <span className="truncate">{reader.name}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question="Delete this announcement?"
        note="It goes away for everyone. Emails already sent stay sent."
        confirm="Delete"
        pending={busy}
        onConfirm={remove}
      />
    </li>
  );
}
