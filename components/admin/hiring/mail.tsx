"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mail, Paperclip, Pencil, Send } from "lucide-react";

import {
  candidateMail,
  checkMailNow,
  disconnectMailbox,
  emailApplicant,
  type MailItem,
} from "@/app/(admin)/hiring/mail-actions";
import { EmailTemplatesDialog } from "@/components/admin/hiring/email-templates";
import { useReturnNotice } from "@/components/admin/hiring/parts";
import { ConfirmButton } from "@/components/admin/sales/controls";
import { ToneBadge } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type {
  ApplicationRow,
  CampaignRow,
  Mailbox,
  Scheduling,
} from "@/data/hiring";
import { fileSize } from "@/lib/hiring/fields";
import { timeAgo } from "@/lib/projects/format";
import { cn } from "@/lib/utils";

const CAREERS = "careers@gammadevelopers.com";

const CONNECTED: Record<string, [ok: boolean, text: string]> = {
  connected: [
    true,
    "The careers mailbox is connected. Emails with applicants come in now.",
  ],
  "wrong-account": [
    false,
    `Sign in as ${CAREERS} on the Google page, not another account.`,
  ],
  refused: [false, "The mailbox was not connected."],
  expired: [false, "That took too long. Press Connect again."],
  failed: [false, "Google did not finish the connection. Try again."],
  "no-key": [false, "The server is missing its encryption key."],
  "no-google": [false, "The server is missing its Google keys."],
};

// The small tag on an applicant's row when their last email is a reply.
export function MailTag({ row }: { row: ApplicationRow }) {
  return row.lastMail?.direction === "in" ? (
    <ToneBadge tone="warning">New reply</ToneBadge>
  ) : null;
}

// Under the campaigns: the one mailbox every campaign writes from.
export function MailboxLine({ mailbox }: { mailbox: Mailbox }) {
  const { pending, save } = useSave();
  useReturnNotice("mailbox", CONNECTED);

  if (mailbox && !mailbox.problem)
    return (
      <p className="text-muted-foreground mt-6 flex flex-wrap items-center gap-x-1.5 px-1 text-[13px] leading-6">
        <span className="min-w-0 break-words">
          Emails go through {mailbox.email}
          {mailbox.syncedAt ? `, checked ${timeAgo(mailbox.syncedAt)}` : ""}.
        </span>
        <ConfirmButton
          variant="link"
          size="none"
          className="text-muted-foreground hover:text-foreground h-auto p-0 text-[13px] font-normal underline underline-offset-4"
          pending={pending}
          question="Disconnect the careers mailbox?"
          note="Emails already here stay. New emails stop coming in, and emails from the dashboard go from the site's address until you connect it again."
          confirm="Disconnect"
          onConfirm={() =>
            save(() => disconnectMailbox(), {
              notice: "Mailbox disconnected",
              loud: true,
            })
          }
        >
          Disconnect
        </ConfirmButton>
      </p>
    );

  return <ConnectMailbox mailbox={mailbox} from="/hiring" className="mt-6" />;
}

function ConnectMailbox({
  mailbox,
  from,
  className,
}: {
  mailbox: Mailbox;
  // The page to come back to.
  from: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-border flex flex-col gap-3 rounded-2xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <p className="min-w-0 text-[14px] leading-6">
        {mailbox
          ? `${mailbox.email} stopped working: ${mailbox.problem}`
          : `Connect ${CAREERS} to see what candidates write back.`}
      </p>
      <Button
        asChild
        size="lg"
        variant={mailbox ? "default" : "outline"}
        className="shrink-0"
      >
        <a
          href={`/api/hiring/mailbox/connect?from=${encodeURIComponent(from)}`}
        >
          <Mail data-icon="inline-start" />
          {mailbox ? "Connect again" : "Connect mailbox"}
        </a>
      </Button>
    </div>
  );
}

// "On Tue, 5 Jan 2027, Ali wrote:" and the lines after it are the earlier
// emails quoted again: folded away.
function splitQuote(body: string) {
  const lines = body.split("\n");
  const at = lines.findIndex(
    (line, index) =>
      /^On .{6,200}wrote:\s*$/.test(line.trim()) ||
      (line.startsWith(">") &&
        lines
          .slice(index)
          .every((rest) => !rest.trim() || rest.startsWith(">"))),
  );
  return at > 0
    ? {
        fresh: lines.slice(0, at).join("\n").trim(),
        quoted: lines.slice(at).join("\n"),
      }
    : { fresh: body.trim(), quoted: "" };
}

const plainSubject = (subject: string) =>
  subject.replace(/^(re|fwd?):\s*/gi, "");

// The newest email is open. Older long ones are folded.
function MailBubble({
  item,
  before,
  newest,
}: {
  item: MailItem;
  before: MailItem | undefined;
  newest: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const { fresh, quoted } = splitQuote(item.body);
  const out = item.direction === "out";
  const text = fresh || item.body.slice(0, 2000);
  const folds = !newest && (text.length > 400 || text.split("\n").length > 7);
  const sameSubject =
    before && plainSubject(before.subject) === plainSubject(item.subject);
  return (
    <li className={cn("flex", out ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[85%]",
          out ? "bg-good-soft" : "bg-muted",
        )}
      >
        <p className="text-muted-foreground text-[12px] leading-5">
          {out
            ? item.sentByName
              ? `${item.sentByName}, from ${item.fromEmail || CAREERS}`
              : `From ${item.fromEmail || CAREERS}`
            : item.fromName || item.fromEmail}
          {" · "}
          <span title={new Date(item.sentAt).toLocaleString("en-GB")}>
            {timeAgo(item.sentAt)}
          </span>
        </p>
        {item.subject && !sameSubject ? (
          <p className="mt-0.5 text-[13px] font-medium">{item.subject}</p>
        ) : null}
        <p
          className={cn(
            "mt-1 text-[14px] leading-6 break-words whitespace-pre-wrap",
            folds && !all && "line-clamp-4",
          )}
        >
          {text}
        </p>
        {folds ? (
          <button
            type="button"
            onClick={() => setAll((was) => !was)}
            className="text-muted-foreground hover:text-foreground mt-1 text-[12.5px] underline-offset-4 hover:underline"
          >
            {all ? "Show less" : "Show all"}
          </button>
        ) : null}
        {quoted && (!folds || all) ? (
          <>
            <button
              type="button"
              onClick={() => setOpen((was) => !was)}
              className="text-muted-foreground hover:text-foreground mt-1 text-[12.5px] underline-offset-4 hover:underline"
            >
              {open ? "Hide earlier messages" : "Show earlier messages"}
            </button>
            {open ? (
              <p className="text-muted-foreground mt-1 text-[13px] leading-5 break-words whitespace-pre-wrap">
                {quoted}
              </p>
            ) : null}
          </>
        ) : null}
        {item.attachments.length ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {item.attachments.map((file) => (
              <li key={file.id}>
                <a
                  href={`/api/hiring/mail/attachment?id=${item.id}&file=${encodeURIComponent(file.id)}`}
                  className="bg-background hover:bg-secondary inline-flex max-w-[260px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px]"
                >
                  <Paperclip className="size-3.5 shrink-0" />
                  <span className="truncate">{file.name}</span>
                  <span className="text-muted-foreground shrink-0">
                    {fileSize(file.size)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

// How often an open page looks for new emails.
const EVERY = 30_000;

// The whole conversation with one candidate. New emails come in on their own
// while the page is open.
export function MailThread({
  row,
  campaign,
  scheduling,
  canEdit,
  className,
}: {
  row: ApplicationRow;
  campaign: CampaignRow;
  scheduling: Scheduling;
  // Runs the campaign: connects the mailbox and edits the templates.
  canEdit: boolean;
  className?: string;
}) {
  const { mailbox } = scheduling;
  const [editing, setEditing] = useState(false);
  useReturnNotice("mailbox", CONNECTED);
  const [items, setItems] = useState<MailItem[] | null>(null);
  const [mayWrite, setMayWrite] = useState(false);
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const { pending, problem, save } = useSave();
  const list = useRef<HTMLUListElement>(null);
  const connected = Boolean(mailbox && !mailbox.problem);
  const last = items?.at(-1)?.id;
  const first = items !== null && !items.length;

  const load = useCallback(async () => {
    const result = await candidateMail(row.id).catch(() => null);
    if (!result?.ok) return;
    setItems(result.data.items);
    setMayWrite(result.data.mayWrite);
  }, [row.id]);

  useEffect(() => {
    let live = true;
    const look = async () => {
      if (document.hidden) return;
      if (connected) await checkMailNow().catch(() => null);
      if (live) await load();
    };
    const begin = window.setTimeout(async () => {
      await load();
      if (live) void look();
    });
    const timer = window.setInterval(look, EVERY);
    document.addEventListener("visibilitychange", look);
    return () => {
      live = false;
      window.clearTimeout(begin);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [load, connected]);

  useEffect(() => {
    const box = list.current;
    if (box && last) box.scrollTop = box.scrollHeight;
  }, [last]);

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {connected ? null : canEdit ? (
        <ConnectMailbox
          mailbox={mailbox}
          from={`/hiring/${campaign.id}/${row.id}?tab=emails`}
          className="mb-3"
        />
      ) : (
        <p className="text-muted-foreground mb-3 text-[13px] leading-5">
          Their replies show here once the careers mailbox is connected.
        </p>
      )}
      {items?.length ? (
        <ul
          ref={list}
          aria-label="Emails"
          className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-3 max-lg:max-h-[60dvh]"
        >
          {items.map((item, index) => (
            <MailBubble
              key={item.id}
              item={item}
              before={items[index - 1]}
              newest={index === items.length - 1}
            />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground flex min-h-32 flex-1 items-center justify-center px-6 text-center text-[14px] leading-6">
          {items === null
            ? "Loading emails"
            : `No emails with ${row.fullName} yet. They go from ${CAREERS}.`}
        </p>
      )}

      {mayWrite ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            save(
              () =>
                emailApplicant({ applicationId: row.id, subject, body: text }),
              {
                done: () => {
                  setText("");
                  setSubject("");
                  void load();
                },
              },
            );
          }}
        >
          {first ? (
            <Input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Subject"
              maxLength={300}
              aria-label="Subject"
              className="h-9 md:h-8"
            />
          ) : null}
          <Textarea
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={first ? "Write an email" : "Write a reply"}
            aria-label="Email"
            maxLength={20000}
            className="max-h-[35dvh] min-h-20"
          />
          {problem ? (
            <p className="text-destructive text-[13px]">{problem.message}</p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            {canEdit ? (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="text-muted-foreground -ml-2"
                onClick={() => setEditing(true)}
              >
                <Pencil data-icon="inline-start" />
                Edit templates
              </Button>
            ) : null}
            <Button
              type="submit"
              size="lg"
              className="ml-auto shrink-0"
              disabled={pending || !text.trim()}
            >
              <Send data-icon="inline-start" />
              {pending ? "Sending" : "Send"}
            </Button>
          </div>
        </form>
      ) : null}
      <EmailTemplatesDialog
        open={editing}
        onClose={() => setEditing(false)}
        campaign={campaign}
        sender={scheduling.sender}
      />
    </div>
  );
}
