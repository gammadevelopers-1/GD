"use client";

import { useState, useTransition } from "react";
import { BellRing, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  addAnnouncement,
  deleteAnnouncement,
} from "@/app/(admin)/announcements/actions";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeading } from "@/components/admin/page-heading";
import {
  ConfirmDialog,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { Problem } from "@/components/admin/sales/parts";
import { Face } from "@/components/admin/work/face";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { PANEL } from "@/lib/admin-ui";
import { ANNOUNCEMENT_MAX, type Announcement } from "@/lib/company/office";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Karachi",
});

export function AnnouncementsScreen({
  announcements,
  owner,
}: {
  announcements: Announcement[];
  owner: boolean;
}) {
  const [writing, setWriting] = useState(false);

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
              onClick={() => setWriting(true)}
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
          {announcements.map((item) => (
            <Post key={item.id} item={item} owner={owner} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={BellRing}
          title="No announcements yet"
          description={
            owner
              ? "Write one and the whole team gets it."
              : "News for the whole team shows up here."
          }
        />
      )}
      <FormDialog
        open={writing}
        onClose={() => setWriting(false)}
        title="New announcement"
      >
        <WriteForm onDone={() => setWriting(false)} />
      </FormDialog>
    </>
  );
}

function WriteForm({ onDone }: { onDone: () => void }) {
  const [body, setBody] = useState("");
  const [problem, setProblem] = useState("");
  const [sending, start] = useTransition();

  const send = () =>
    start(async () => {
      setProblem("");
      const result = await addAnnouncement(body).catch(() => null);
      if (!result?.ok) {
        setProblem(
          result?.error ?? "The announcement was not sent. Try again.",
        );
        return;
      }
      toast.success("Sent to everyone");
      onDone();
    });

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim() && !sending) send();
      }}
    >
      <FormField label="Message" htmlFor="announcement">
        <Textarea
          id="announcement"
          autoFocus
          rows={5}
          maxLength={ANNOUNCEMENT_MAX}
          placeholder="25th of December is off"
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </FormField>
      <p className="text-muted-foreground text-[13px]">
        Everyone gets a notification and an email.
      </p>
      {problem ? <Problem>{problem}</Problem> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={sending || !body.trim()}>
          {sending ? <Spinner data-icon="inline-start" /> : null}
          Send to everyone
        </Button>
      </DialogFooter>
    </form>
  );
}

function Post({ item, owner }: { item: Announcement; owner: boolean }) {
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();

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
    <li
      id={item.id}
      className="flex scroll-mt-(--shell-top) items-start gap-3 px-4 py-3 sm:gap-4 sm:px-5"
    >
      <span className="bg-gd-green/14 text-gd-green-ink grid size-9 shrink-0 place-items-center rounded-lg">
        <BellRing className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="sm:flex sm:gap-8">
          <p className="min-w-0 flex-1 pt-1.5 text-sm leading-6 font-medium [overflow-wrap:anywhere] whitespace-pre-line sm:pb-1.5">
            {item.body}
          </p>
          <time
            dateTime={item.createdAt}
            className="text-muted-foreground shrink-0 text-[13px] leading-6 tabular-nums sm:py-1.5"
          >
            {dateFormat.format(new Date(item.createdAt))}
          </time>
        </div>
        {owner ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 pb-1 text-[13px]">
            <span className="text-muted-foreground tabular-nums">
              Read by {item.readers.length} of {item.team}
            </span>
            {item.readers.length ? (
              <ul className="contents">
                {item.readers.map((reader) => (
                  <li
                    key={reader.id}
                    title={`Read ${dateFormat.format(new Date(reader.readAt))}`}
                    className="flex min-w-0 items-center gap-2"
                  >
                    <Face name={reader.name} photo={reader.photo} />
                    <span className="truncate">{reader.name}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
      {owner ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Delete announcement"
          className="text-muted-foreground -mr-2 size-10 shrink-0 max-md:-mt-0.5 md:mt-0.5 md:size-8"
          onClick={() => setAsking(true)}
        >
          <Trash2 />
        </Button>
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
