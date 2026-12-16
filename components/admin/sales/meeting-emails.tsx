"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import { saveMeetingEmails } from "@/app/(admin)/sales/actions";
import { Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function MeetingEmails({ emails }: { emails: string[] }) {
  const [list, setList] = useState(emails);
  const [draft, setDraft] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const { pending, problem, save } = useSave();
  const changed = list.join() !== emails.join();

  const add = () => {
    const email = draft.trim().toLowerCase();
    if (!email) return;
    if (!EMAIL.test(email)) return setWrong("That email is not right.");
    if (list.includes(email)) return setWrong("That email is already here.");
    if (list.length >= 10) return setWrong("Up to 10 emails.");
    setList([...list, email]);
    setDraft("");
    setWrong(null);
  };

  return (
    <Card className="bg-gd-panel border-black/[0.07] py-0 shadow-none">
      <CardContent className="p-5">
        <h2 className="mb-4 font-mono text-[9px] tracking-[0.16em] text-black/35 uppercase">
          Meeting emails
        </h2>

        {list.length ? (
          <ul className="mb-4 flex flex-wrap gap-2">
            {list.map((email) => (
              <li
                key={email}
                className="flex items-center gap-1 rounded-full border border-black/[0.09] bg-white py-1 pr-1 pl-3 text-[12.5px] break-all"
              >
                {email}
                <Button
                  type="button"
                  variant="bare"
                  size="none"
                  aria-label={`Remove ${email}`}
                  onClick={() => setList(list.filter((item) => item !== email))}
                  className={cn(
                    "size-6 rounded-full text-black/40 hover:bg-black/[0.06] hover:text-black",
                    FOCUS_RING,
                  )}
                >
                  <X className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        <form
          className="flex max-w-md gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <Input
            type="email"
            variant="admin"
            aria-label="Email to add"
            placeholder="name@company.com"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setWrong(null);
            }}
          />
          <Button
            type="submit"
            variant="admin-secondary"
            size="admin"
            className="shrink-0 text-[13px]"
          >
            <Plus className="size-3.5" />
            Add
          </Button>
        </form>
        {wrong ? <Problem className="mt-2">{wrong}</Problem> : null}
        {problem ? <Problem className="mt-2">{problem.message}</Problem> : null}

        {changed ? (
          <div className="mt-5 flex gap-2 border-t border-black/[0.07] pt-4">
            <Button
              type="button"
              variant="admin-cta"
              size="admin"
              data-button-fill
              disabled={pending}
              onClick={() =>
                save(() => saveMeetingEmails(list), {
                  notice: "Meeting emails saved",
                })
              }
              className="text-[13px]"
            >
              <span className="button-fill-fx__label">Save</span>
            </Button>
            <Button
              type="button"
              variant="admin-ghost"
              size="admin"
              onClick={() => {
                setList(emails);
                setWrong(null);
              }}
              className="text-[13px]"
            >
              Undo
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
