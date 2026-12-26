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
  team,
  owner,
}: {
  announcements: Announcement[];
  team: number;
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
        <ul className="space-y-3">
          {announcements.map((item) => (
            <Post key={item.id} item={item} team={team} owner={owner} />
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

function Post({
  item,
  team,
  owner,
}: {
  item: Announcement;
  team: number;
  owner: boolean;
}) {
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
      className={cn(
        PANEL,
        "scroll-mt-(--shell-top) rounded-2xl bg-white p-4 sm:p-5",
      )}
    >
      <p className="text-sm leading-6 [overflow-wrap:anywhere] whitespace-pre-line">
        {item.body}
      </p>
      <div className="text-muted-foreground mt-2 flex min-h-8 items-center gap-3 text-[13px] tabular-nums">
        <span className="flex-1">
          {dateFormat.format(new Date(item.createdAt))}
        </span>
        {owner ? (
          <>
            <span>
              Read by {item.readBy} of {team}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Delete announcement"
              className="-mr-2 size-10 md:size-8"
              onClick={() => setAsking(true)}
            >
              <Trash2 />
            </Button>
          </>
        ) : null}
      </div>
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
