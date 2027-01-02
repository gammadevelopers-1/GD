"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

import { saveInviteEmail } from "@/app/(admin)/hiring/actions";
import { inviteToInterview } from "@/app/(admin)/hiring/booking-actions";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignRow, Scheduling } from "@/data/hiring";
import { addDays, dayKey } from "@/lib/booking/schedule";
import {
  fillWords,
  hoursText,
  INVITE_BODY,
  INVITE_DAYS,
  INVITE_DAYS_MAX,
  INVITE_SUBJECT,
  INVITE_WORDS,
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
          ? "Invite email"
          : people.length === 1
            ? `Invite ${people[0].name}`
            : "Invite to an interview"
      }
      wide
    >
      {open ? (
        <>
          {writing ? (
            <InviteEmailForm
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
              Edit email
            </Button>
          ) : null}
        </div>
        <div className="bg-muted rounded-xl px-4 py-3">
          <p className="text-muted-foreground text-[13px] leading-5">
            From {words.sender}
          </p>
          <p className="text-[14px] leading-6 font-medium">
            {fillWords(campaign.invite.subject || INVITE_SUBJECT, words)}
          </p>
          <p className="mt-2 max-h-56 overflow-y-auto text-[14px] leading-6 break-words whitespace-pre-wrap">
            {fillWords(campaign.invite.body || INVITE_BODY, words)}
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

export function InviteEmailDialog({
  open,
  onClose,
  campaign,
  sender,
}: {
  open: boolean;
  onClose: () => void;
  campaign: CampaignRow;
  sender: string;
}) {
  return (
    <FormDialog open={open} onClose={onClose} title="Invite email" wide>
      {open ? (
        <InviteEmailForm campaign={campaign} sender={sender} onDone={onClose} />
      ) : null}
    </FormDialog>
  );
}

function InviteEmailForm({
  campaign,
  sender,
  onDone,
}: {
  campaign: CampaignRow;
  sender: string;
  onDone: () => void;
}) {
  const [from, setFrom] = useState(campaign.invite.from || sender);
  const [subject, setSubject] = useState(
    campaign.invite.subject || INVITE_SUBJECT,
  );
  const [body, setBody] = useState(campaign.invite.body || INVITE_BODY);
  const box = useRef<HTMLTextAreaElement>(null);
  const { pending, problem, save } = useSave();

  const insert = (word: string) => {
    const at = box.current;
    const [start, end] = at
      ? [at.selectionStart, at.selectionEnd]
      : [body.length, body.length];
    const text = `[${word}]`;
    setBody(`${body.slice(0, start)}${text}${body.slice(end)}`);
    window.requestAnimationFrame(() => {
      at?.focus();
      at?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save(() => saveInviteEmail(campaign.id, { from, subject, body }), {
          notice: "Email saved",
          done: onDone,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <FormField label="From" htmlFor="invite-from">
          <Input
            id="invite-from"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            placeholder={NO_SENDER}
            maxLength={80}
            className="h-9 md:h-8"
          />
        </FormField>
        <FormField label="Subject" htmlFor="invite-subject">
          <Input
            id="invite-subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            maxLength={200}
            className="h-9 md:h-8"
          />
        </FormField>
      </div>
      <FormField label="Email" htmlFor="invite-body">
        <Textarea
          ref={box}
          id="invite-body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={5000}
          rows={14}
          className="max-h-[50dvh] min-h-60"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground mr-1 text-[13px]">
            Filled in for each person:
          </span>
          {INVITE_WORDS.map((word) => (
            <Button
              key={word}
              type="button"
              variant="secondary"
              size="sm"
              className="font-normal"
              onClick={() => insert(word)}
            >
              {word}
            </Button>
          ))}
        </div>
      </FormField>
      <FormEnd
        pending={pending}
        label="Save email"
        problem={problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
