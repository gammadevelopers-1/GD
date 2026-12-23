"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import { saveFollowDays } from "@/app/(admin)/sales/actions";
import { Nothing, Problem, Panel } from "@/components/admin/sales/parts";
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

export function FollowDays({ days }: { days: number[] }) {
  const [list, setList] = useState(days);
  const [draft, setDraft] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const { pending, problem, save } = useSave();
  const changed = list.join() !== days.join();

  const add = () => {
    if (!draft.trim()) return;
    const day = Number(draft);
    if (!Number.isInteger(day) || day < 1 || day > 365)
      return setWrong("Use a day from 1 to 365.");
    if (list.includes(day)) return setWrong("That day is already here.");
    if (list.length >= 12) return setWrong("Up to 12 follow ups.");
    setList([...list, day].sort((a, b) => a - b));
    setDraft("");
    setWrong(null);
  };

  return (
    <Panel title="Follow up days">
      {list.length ? (
        <ul className="mb-4 flex flex-wrap gap-2">
          {list.map((day) => (
            <li key={day} className="max-w-full">
              <Badge
                variant="secondary"
                className="h-7 max-w-full pr-1 tabular-nums"
              >
                <span className="truncate">Day {day}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove day ${day}`}
                  onClick={() => setList(list.filter((other) => other !== day))}
                  className="size-5 rounded-full"
                >
                  <X />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mb-4">
          <Nothing>No follow ups are planned.</Nothing>
        </div>
      )}

      <form
        className="max-w-56"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <InputGroup className="h-9 md:h-8">
          <InputGroupInput
            type="number"
            min={1}
            max={365}
            aria-label="Day to add"
            placeholder="Day"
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
              save(() => saveFollowDays(list), {
                notice: "Follow up days saved",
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
              setList(days);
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
