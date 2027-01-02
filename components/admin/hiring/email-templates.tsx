"use client";

import { useRef, useState } from "react";

import { saveEmails } from "@/app/(admin)/hiring/actions";
import {
  Choose,
  FormDialog,
  FormField,
} from "@/components/admin/sales/controls";
import { FormEnd } from "@/components/admin/sales/person-form";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignRow } from "@/data/hiring";
import {
  EMAIL_KINDS,
  EMAILS,
  NO_SENDER,
  parseEmails,
  type EmailKind,
  type EmailText,
} from "@/lib/hiring/fields";

export function EmailTemplatesDialog({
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
    <FormDialog open={open} onClose={onClose} title="Email templates" wide>
      {open ? (
        <EmailTemplatesForm
          campaign={campaign}
          sender={sender}
          onDone={onClose}
        />
      ) : null}
    </FormDialog>
  );
}

// Every email this campaign's candidates get on their own. Changes to
// several of them are saved together.
export function EmailTemplatesForm({
  campaign,
  sender,
  onDone,
}: {
  campaign: CampaignRow;
  sender: string;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<EmailKind>("invite");
  const [from, setFrom] = useState(campaign.emailsFrom || sender);
  const [texts, setTexts] = useState(campaign.emails);
  const [wrong, setWrong] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const { pending, problem, save } = useSave();
  const { subject, body } = texts[kind];
  const original = EMAILS[kind];

  const change = (patch: Partial<EmailText>) => {
    setWrong("");
    setTexts((old) => ({ ...old, [kind]: { ...old[kind], ...patch } }));
  };
  const insert = (word: string) => {
    const at = box.current;
    const [start, end] = at
      ? [at.selectionStart, at.selectionEnd]
      : [body.length, body.length];
    const text = `[${word}]`;
    change({ body: `${body.slice(0, start)}${text}${body.slice(end)}` });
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
        const checked = parseEmails({ from, texts });
        if (!checked.ok) {
          setKind(checked.kind);
          setWrong(checked.message);
          return;
        }
        save(() => saveEmails(campaign.id, { from, texts }), {
          notice: "Emails saved",
          done: onDone,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Email" htmlFor="email-kind">
          <Choose
            id="email-kind"
            label="Email"
            value={kind}
            onChange={(next) => {
              setWrong("");
              setKind(next as EmailKind);
            }}
            options={EMAIL_KINDS.map((value) => ({
              value,
              label: EMAILS[value].label,
            }))}
          />
        </FormField>
        <FormField label="From" htmlFor="email-from">
          <Input
            id="email-from"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            placeholder={NO_SENDER}
            maxLength={80}
            className="h-9 md:h-8"
          />
        </FormField>
      </div>
      <FormField label="Subject" htmlFor="email-subject">
        <Input
          id="email-subject"
          value={subject}
          onChange={(event) => change({ subject: event.target.value })}
          maxLength={200}
          className="h-9 md:h-8"
        />
      </FormField>
      <FormField label="Message" htmlFor="email-body">
        <Textarea
          ref={box}
          id="email-body"
          value={body}
          onChange={(event) => change({ body: event.target.value })}
          maxLength={5000}
          rows={14}
          className="max-h-[45dvh] min-h-60"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground mr-1 text-[13px]">
            Filled in for each person:
          </span>
          {original.words.map((word) => (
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
          {subject !== original.subject || body !== original.body ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="text-muted-foreground hover:text-foreground ml-auto px-0 font-normal"
              onClick={() =>
                change({ subject: original.subject, body: original.body })
              }
            >
              Back to the original
            </Button>
          ) : null}
        </div>
      </FormField>
      <FormEnd
        pending={pending}
        label="Save"
        problem={wrong || problem?.message}
        onCancel={onDone}
      />
    </form>
  );
}
