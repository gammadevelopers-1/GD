"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";

import { inviteToInterview } from "@/app/(admin)/hiring/booking-actions";
import { EmailTemplatesForm } from "@/components/admin/hiring/email-templates";
import { CopyLink } from "@/components/admin/hiring/parts";
import {
  Choose,
  DatePicker,
  FormDialog,
  FormField,
  Pills,
} from "@/components/admin/sales/controls";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type { CampaignRow, Scheduling } from "@/data/hiring";
import { addDays, dayKey } from "@/lib/booking/schedule";
import {
  fillWords,
  hoursText,
  INVITE_DAYS,
  INVITE_DAYS_MAX,
  NO_SENDER,
} from "@/lib/hiring/fields";

const ZONE = "Asia/Karachi";

type Person = { id: string; name: string };

export function InviteDialog({
  open,
  onClose,
  campaign,
  people,
  scheduling,
  canEdit,
}: {
  open: boolean;
  onClose: () => void;
  campaign: CampaignRow;
  people: Person[];
  scheduling: Scheduling;
  // May change the email's words.
  canEdit: boolean;
}) {
  const [writing, setWriting] = useState(false);
  const close = () => {
    setWriting(false);
    onClose();
  };
  return (
    <FormDialog
      open={open}
      onClose={close}
      title={
        writing
          ? "Email templates"
          : people.length === 1
            ? `Invite ${people[0].name}`
            : "Invite to an interview"
      }
      wide
    >
      {open ? (
        <>
          {writing ? (
            <EmailTemplatesForm
              campaign={campaign}
              sender={scheduling.sender}
              onDone={() => setWriting(false)}
            />
          ) : null}
          <div hidden={writing}>
            <InviteForm
              campaign={campaign}
              people={people}
              scheduling={scheduling}
              onWrite={canEdit ? () => setWriting(true) : null}
              onDone={close}
            />
          </div>
        </>
      ) : null}
    </FormDialog>
  );
}

function InviteForm({
  campaign,
  people,
  scheduling,
  onWrite,
  onDone,
}: {
  campaign: CampaignRow;
  people: Person[];
  scheduling: Scheduling;
  onWrite: (() => void) | null;
  onDone: () => void;
}) {
  const { pending, problem, save } = useSave();
  const today = dayKey(new Date(), ZONE);
  const ready = scheduling.interviewers.filter(
    (item) => item.calendarEmail && item.hours,
  );
  const [picked, setPicked] = useState(people.map((person) => person.id));
  const [interviewerId, setInterviewer] = useState(
    (ready.find((item) => item.isMe) ?? ready[0])?.id ?? "",
  );
  const [toDate, setToDate] = useState(addDays(today, INVITE_DAYS));
  const [handover, setHandover] = useState<string | null>(null);
  const chosen = ready.find((item) => item.id === interviewerId);

  if (!ready.length)
    return (
      <div className="space-y-4">
        <p className="text-[14px] leading-6">
          Nobody has interview hours on this campaign yet, so there are no times
          to offer. Set yours on the Interviews tab first.
        </p>
        <DialogFooter>
          <Button type="button" size="lg" onClick={onDone}>
            Close
          </Button>
        </DialogFooter>
      </div>
    );

  if (handover)
    return (
      <div className="space-y-4">
        <p className="text-[14px] leading-6">
          The invite is made, but the email did not go. Send this link to them
          yourself. They pick a time from it.
        </p>
        <p className="bg-muted rounded-lg px-3 py-2 text-[13px] break-all select-all">
          {handover}
        </p>
        <DialogFooter>
          <CopyLink link={handover} />
          <Button type="button" size="lg" onClick={onDone}>
            Done
          </Button>
        </DialogFooter>
      </div>
    );

  const first = people.find((person) => picked.includes(person.id));
  const words = {
    "first name": first?.name.trim().split(/\s+/)[0] ?? "",
    role: campaign.title,
    interviewer: chosen?.name ?? "",
    length: `${chosen?.hours?.minutes ?? 30} minute`,
    link: "(their own booking link)",
    sender: scheduling.sender || NO_SENDER,
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(
          () =>
            inviteToInterview({
              campaignId: campaign.id,
              applicationIds: picked,
              interviewerId,
              toDate,
              timezone: ZONE,
            }),
          {
            done: (data) => {
              if (data.emailed) toast.success(data.message);
              else toast.warning(data.message);
              if (data.link) setHandover(data.link);
              else onDone();
            },
          },
        );
      }}
    >
      {people.length > 1 ? (
        <FormField label="Who">
          <div className="max-h-44 overflow-y-auto">
            <Pills
              many
              label="Who"
              value={picked}
              onChange={setPicked}
              options={people.map((person) => ({
                value: person.id,
                label: person.name,
              }))}
            />
          </div>
        </FormField>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Interviewer" htmlFor="invite-interviewer">
          <Choose
            id="invite-interviewer"
            label="Interviewer"
            value={interviewerId}
            onChange={setInterviewer}
            options={ready.map((item) => ({
              value: item.id,
              label: item.isMe ? `${item.name} (you)` : item.name,
            }))}
          />
        </FormField>
        <FormField label="They can book until">
          <DatePicker
            label="They can book until"
            value={toDate}
            from={today}
            to={addDays(today, INVITE_DAYS_MAX)}
            onChange={setToDate}
          />
        </FormField>
      </div>
      {chosen?.hours ? (
        <p className="text-muted-foreground text-[13px] leading-5">
          {hoursText(chosen.hours.week)}, {chosen.hours.minutes} minutes each
        </p>
      ) : null}

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <p className="text-sm font-medium">Email</p>
          {onWrite ? (
            <Button type="button" variant="ghost" size="sm" onClick={onWrite}>
              <Pencil data-icon="inline-start" />
              Edit template
            </Button>
          ) : null}
        </div>
        <div className="bg-muted rounded-xl px-4 py-3">
          <p className="text-muted-foreground text-[13px] leading-5">
            From {words.sender}
          </p>
          <p className="text-[14px] leading-6 font-medium">
            {fillWords(campaign.emails.invite.subject, words)}
          </p>
          <p className="mt-2 max-h-56 overflow-y-auto text-[14px] leading-6 break-words whitespace-pre-wrap">
            {fillWords(campaign.emails.invite.body, words)}
          </p>
        </div>
      </div>

      <FormEnd
        pending={pending}
        disabled={!picked.length || !chosen}
        label={
          people.length === 1
            ? "Send invite"
            : `Send ${picked.length} ${picked.length === 1 ? "invite" : "invites"}`
        }
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
