"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Mail, Paperclip, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";

import {
  candidateMail,
  checkMailNow,
  disconnectMailbox,
  emailApplicant,
  type MailItem,
} from "@/app/(admin)/hiring/mail-actions";
import { ConfirmButton } from "@/components/admin/sales/controls";
import { Panel, ToneBadge } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ApplicationRow, Scheduling } from "@/data/hiring";
import { fileSize } from "@/lib/hiring/fields";
import { timeAgo } from "@/lib/projects/format";
import { cn } from "@/lib/utils";

const CAREERS = "careers@gammadevelopers.com";

const CONNECTED: Record<string, [ok: boolean, text: string]> = {
  connected: [true, "The careers mailbox is connected. Emails with applicants come in now."],
  "wrong-account": [false, `Sign in as ${CAREERS} on the Google page, not another account.`],
  refused: [false, "The mailbox was not connected."],
  expired: [false, "That took too long. Press Connect again."],
  failed: [false, "Google did not finish the connection. Try again."],
  "no-key": [false, "The server is missing its encryption key."],
  "no-google": [false, "The server is missing its Google keys."],
};

function useMailboxResult() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const result = params.get("mailbox");
  useEffect(() => {
    const found = result ? CONNECTED[result] : null;
    if (!found) return;
    if (found[0]) toast.success(found[1]);
    else toast.error(found[1]);
    router.replace(path, { scroll: false });
  }, [result, router, path]);
}

// The small tag on an applicant's row when their last email is a reply.
export function MailTag({ row }: { row: ApplicationRow }) {
  return row.lastMail?.direction === "in" ? (
    <ToneBadge tone="warning">New reply</ToneBadge>
  ) : null;
}

// On the campaign page, for whoever runs Hiring: the careers mailbox.
export function MailboxPanel({
  mailbox,
  back,
}: {
  mailbox: Scheduling["mailbox"];
  back: string;
}) {
  const { pending, save } = useSave();
  useMailboxResult();
  const connect = `/api/hiring/mailbox/connect?from=${encodeURIComponent(back)}`;
  return (
    <Panel className="mb-6" title="Candidate emails">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-[14px] leading-6">
          {mailbox && !mailbox.problem ? (
            <p>
              <Mail className="text-gd-green-ink mr-1.5 inline size-4 align-[-3px]" />
              Connected to <span className="font-medium">{mailbox.email}</span>.
              Every email with an applicant shows on their page, and emails
              sent from here go out from it.
              {mailbox.syncedAt ? (
                <span className="text-muted-foreground">
                  {" "}
                  Checked {timeAgo(mailbox.syncedAt)}.
                </span>
              ) : null}
            </p>
          ) : mailbox?.problem ? (
            <p>
              The mailbox has a problem: {mailbox.problem}
            </p>
          ) : (
            <p className="text-muted-foreground">
              Connect {CAREERS} to see every email with applicants here, and
              to send from it. Sign in as that mailbox on the Google page.
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {mailbox ? (
            <ConfirmButton
              variant="ghost"
              size="lg"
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
          ) : null}
          {!mailbox || mailbox.problem ? (
            <Button asChild size="lg" variant={mailbox ? "default" : "outline"}>
              <a href={connect}>
                <Mail data-icon="inline-start" />
                {mailbox ? "Connect again" : "Connect the mailbox"}
              </a>
            </Button>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}

// "On Tue, 5 Jan 2027, Ali wrote:" and the lines after it are the earlier
// emails quoted again: folded away.
function splitQuote(body: string) {
  const lines = body.split("\n");
  const at = lines.findIndex(
    (line, index) =>
      /^On .{6,200}wrote:\s*$/.test(line.trim()) ||
      (line.startsWith(">") && lines.slice(index).every((rest) => !rest.trim() || rest.startsWith(">"))),
  );
  return at > 0
    ? { fresh: lines.slice(0, at).join("\n").trim(), quoted: lines.slice(at).join("\n") }
    : { fresh: body.trim(), quoted: "" };
}

function MailBubble({ item }: { item: MailItem }) {
  const [open, setOpen] = useState(false);
  const { fresh, quoted } = splitQuote(item.body);
  const out = item.direction === "out";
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
        {item.subject ? (
          <p className="mt-0.5 text-[13px] font-medium">{item.subject}</p>
        ) : null}
        <p className="mt-1 text-[14px] leading-6 break-words whitespace-pre-wrap">
          {fresh || item.body.slice(0, 2000)}
        </p>
        {quoted ? (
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

// On an applicant: every email with them, and a box to write.
export function MailSection({
  row,
  mailbox,
}: {
  row: ApplicationRow;
  mailbox: Scheduling["mailbox"];
}) {
  const [items, setItems] = useState<MailItem[] | null>(null);
  const [mayWrite, setMayWrite] = useState(false);
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [stamp, setStamp] = useState(0);
  const { pending, problem, save } = useSave();
  const checking = useSave();

  useEffect(() => {
    let live = true;
    candidateMail(row.id).then((result) => {
      if (!live || !result.ok) return;
      setItems(result.data.items);
      setMayWrite(result.data.mayWrite);
    });
    return () => {
      live = false;
    };
  }, [row.id, stamp]);

  const reload = () => setStamp((was) => was + 1);
  const first = items !== null && !items.length;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold">Emails</h3>
        {mailbox ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={checking.pending}
            onClick={() =>
              checking.save(() => checkMailNow(), {
                loud: true,
                done: (added) => {
                  if (added) toast.success(`${added} new`);
                  reload();
                },
              })
            }
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(checking.pending && "animate-spin")}
            />
            Check for new mail
          </Button>
        ) : null}
      </div>

      {items === null ? (
        <p className="text-muted-foreground text-[13px]">Loading emails...</p>
      ) : items.length ? (
        <ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
          {items.map((item) => (
            <MailBubble key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-[13px] leading-5">
          {mailbox
            ? `No emails with ${row.email} yet.`
            : "No emails yet. Once the careers mailbox is connected (on the Hiring page), every email with them shows here."}
        </p>
      )}

      {mayWrite ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            save(
              () =>
                emailApplicant({
                  applicationId: row.id,
                  subject,
                  body: text,
                }),
              {
                notice: "Email sent",
                done: () => {
                  setText("");
                  setSubject("");
                  reload();
                },
              },
            );
          }}
        >
          {first ? (
            <Input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Subject: About your application to Gamma Developers"
              maxLength={300}
              aria-label="Subject"
            />
          ) : null}
          <Textarea
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={first ? `Write to ${row.fullName}...` : "Write a reply..."}
            aria-label="Email"
            maxLength={20000}
          />
          {problem ? (
            <p className="text-destructive text-[13px]">{problem.message}</p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <p className="text-muted-foreground text-[12.5px] leading-5">
              {mailbox
                ? `Goes from ${mailbox.email}${first ? "" : ", in the same thread"}.`
                : `Goes from the site's address; their reply lands in ${CAREERS}.`}
            </p>
            <Button type="submit" size="lg" disabled={pending || !text.trim()}>
              <Send data-icon="inline-start" />
              {pending ? "Sending..." : "Send"}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
