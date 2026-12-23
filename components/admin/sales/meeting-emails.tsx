"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import { saveMeetingEmails } from "@/app/(admin)/sales/actions";
import { Problem, Panel } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Badge } from "@/components/ui/badge";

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
    <Panel title="Meeting emails">
      {list.length ? (
        <ul className="mb-4 flex flex-wrap gap-2">
          {list.map((email) => (
            <li key={email} className="max-w-full">
              <Badge
                variant="secondary"
                className="h-7 max-w-full pr-1 tabular-nums"
              >
                <span className="truncate">{email}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${email}`}
                  onClick={() =>
                    setList(list.filter((other) => other !== email))
                  }
                  className="size-5 rounded-full"
                >
                  <X />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}

      <form
        className="max-w-md"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <InputGroup className="h-9 md:h-8">
          <InputGroupInput
            type="email"
            aria-label="Email to add"
            placeholder="name@company.com"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setWrong(null);
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton type="submit" variant="secondary">
              <Plus />
              Add
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
      {wrong ? <Problem className="mt-2">{wrong}</Problem> : null}
      {problem ? <Problem className="mt-2">{problem.message}</Problem> : null}

      {changed ? (
        <div className="border-border mt-5 flex gap-2 border-t pt-4">
          <Button
            type="button"
            size="lg"
            disabled={pending}
            onClick={() =>
              save(() => saveMeetingEmails(list), {
                notice: "Meeting emails saved",
              })
            }
          >
            {pending ? <Spinner data-icon="inline-start" /> : null}
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => {
              setList(emails);
              setWrong(null);
            }}
          >
            Undo
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}
